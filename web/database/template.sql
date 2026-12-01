-- Facility schema for the first resident-management screens.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS staff (
  google_sub TEXT PRIMARY KEY, email TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS session (
  token_hash TEXT PRIMARY KEY,
  staff_sub TEXT NOT NULL REFERENCES staff(google_sub),
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS resident (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  birth_date TEXT NOT NULL CHECK (date(birth_date, '+0 days') IS birth_date)
);
-- UTC timestamps are stored as Unix seconds. Discharge is the exclusive end.
CREATE TABLE IF NOT EXISTS admission (
  id INTEGER PRIMARY KEY,
  resident_id INTEGER NOT NULL REFERENCES resident(id),
  admitted_at INTEGER NOT NULL,
  discharged_at INTEGER CHECK (discharged_at >= admitted_at),
  UNIQUE (resident_id, admitted_at)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS one_open_admission
  ON admission(resident_id) WHERE discharged_at IS NULL;
-- Grade validity uses local calendar dates; valid_until is inclusive.
CREATE TABLE IF NOT EXISTS recognition (
  resident_id INTEGER NOT NULL REFERENCES resident(id),
  effective_on TEXT NOT NULL CHECK (date(effective_on, '+0 days') IS effective_on),
  grade TEXT NOT NULL CHECK (grade IN ('1','2','3','4','5','인지지원')),
  valid_until TEXT NOT NULL CHECK (date(valid_until, '+0 days') IS valid_until AND valid_until >= effective_on),
  PRIMARY KEY (resident_id, effective_on)
) STRICT;
-- Each move takes effect immediately and supersedes the previous assignment.
CREATE TABLE IF NOT EXISTS room_assignment (
  admission_id INTEGER NOT NULL REFERENCES admission(id),
  effective_at INTEGER NOT NULL,
  room_name TEXT NOT NULL CHECK (length(trim(room_name)) > 0),
  PRIMARY KEY (admission_id, effective_at)
) STRICT;
CREATE TABLE IF NOT EXISTS staff_role (
  staff_id TEXT NOT NULL REFERENCES staff(google_sub),
  role TEXT NOT NULL, PRIMARY KEY(staff_id,role)
) STRICT;
CREATE TABLE IF NOT EXISTS assessment_template_version (
  id INTEGER PRIMARY KEY, assessment_type TEXT NOT NULL CHECK(assessment_type IN ('basic','needs','outcome','case_followup')),
  tool_code TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, UNIQUE(tool_code,version)
) STRICT;
CREATE TABLE IF NOT EXISTS assessment_template_item (
  template_id INTEGER NOT NULL REFERENCES assessment_template_version(id),
  item_code TEXT NOT NULL, domain TEXT NOT NULL, prompt TEXT NOT NULL, value_type TEXT NOT NULL CHECK(value_type IN ('text','number','boolean')),
  required_role TEXT NOT NULL, required INTEGER NOT NULL CHECK(required IN (0,1)), PRIMARY KEY(template_id,item_code)
) STRICT;
CREATE TABLE IF NOT EXISTS assessment (
  id INTEGER PRIMARY KEY, admission_id INTEGER NOT NULL REFERENCES admission(id),
  template_id INTEGER NOT NULL REFERENCES assessment_template_version(id), assessed_on TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','complete')), author_id TEXT NOT NULL REFERENCES staff(google_sub),
  created_at INTEGER NOT NULL DEFAULT(unixepoch()), revision INTEGER NOT NULL DEFAULT 1,
  completed_by TEXT REFERENCES staff(google_sub), completed_at INTEGER, UNIQUE(id,template_id)
) STRICT;
CREATE TABLE IF NOT EXISTS assessment_answer (
  assessment_id INTEGER NOT NULL, template_id INTEGER NOT NULL, item_code TEXT NOT NULL,
  value_json TEXT NOT NULL CHECK(json_valid(value_json)), raw_score REAL,
  author_id TEXT NOT NULL REFERENCES staff(google_sub), recorded_at INTEGER NOT NULL DEFAULT(unixepoch()),
  PRIMARY KEY(assessment_id,item_code), FOREIGN KEY(assessment_id,template_id) REFERENCES assessment(id,template_id),
  FOREIGN KEY(template_id,item_code) REFERENCES assessment_template_item(template_id,item_code)
) STRICT;
CREATE TABLE IF NOT EXISTS care_plan_version (
  id INTEGER PRIMARY KEY, admission_id INTEGER NOT NULL REFERENCES admission(id), version_no INTEGER NOT NULL,
  previous_id INTEGER REFERENCES care_plan_version(id), status TEXT NOT NULL CHECK(status IN ('draft','confirmed')),
  effective_from TEXT NOT NULL, effective_until TEXT, change_reason TEXT,
  author_id TEXT NOT NULL REFERENCES staff(google_sub), confirmed_by TEXT REFERENCES staff(google_sub), confirmed_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 1, UNIQUE(admission_id,version_no),
  CHECK(effective_until IS NULL OR effective_until>=effective_from)
) STRICT;
CREATE TABLE IF NOT EXISTS care_plan_item (
  id INTEGER PRIMARY KEY, plan_id INTEGER NOT NULL REFERENCES care_plan_version(id), service_code TEXT NOT NULL,
  assistance_level TEXT NOT NULL, frequency TEXT NOT NULL, count INTEGER NOT NULL CHECK(count>0),
  scheduled_time TEXT NOT NULL, effective_from TEXT NOT NULL, effective_until TEXT,
  responsible_role TEXT NOT NULL, note TEXT, CHECK(effective_until IS NULL OR effective_until>=effective_from)
) STRICT;
CREATE TABLE IF NOT EXISTS care_plan_evidence (
  plan_id INTEGER NOT NULL REFERENCES care_plan_version(id), assessment_id INTEGER NOT NULL REFERENCES assessment(id),
  PRIMARY KEY(plan_id,assessment_id)
) STRICT;
CREATE TABLE IF NOT EXISTS command_receipt (
  actor_id TEXT NOT NULL REFERENCES staff(google_sub), request_id TEXT NOT NULL,
  operation TEXT NOT NULL, payload_hash TEXT NOT NULL, response_json TEXT NOT NULL,
  PRIMARY KEY(actor_id,request_id)
) STRICT;
CREATE TABLE IF NOT EXISTS basic_assessment_category (
  template_id INTEGER PRIMARY KEY REFERENCES assessment_template_version(id),
  category TEXT NOT NULL CHECK (category IN ('fall','pressure_injury','cognition'))
) STRICT;
-- Application role definitions are shared reference data. Membership is facility-local.
CREATE TABLE IF NOT EXISTS role_permission (
  role TEXT NOT NULL,
  permission TEXT NOT NULL,
  PRIMARY KEY(role,permission)
) STRICT;
INSERT OR IGNORE INTO role_permission VALUES
 ('viewer','care.read'),
 ('admissions_clerk','care.read'),('admissions_clerk','admission.write'),
 ('care_worker','care.read'),('care_worker','assessment.write'),
 ('assessor','care.read'),('assessor','assessment.write'),
 ('plan_editor','care.read'),('plan_editor','plan.write'),
 ('plan_manager','care.read'),('plan_manager','plan.write'),('plan_manager','plan.confirm');
INSERT OR IGNORE INTO role_permission VALUES ('care_worker','meal.write');
CREATE TABLE IF NOT EXISTS care_plan_meal (
  item_id INTEGER PRIMARY KEY REFERENCES care_plan_item(id) ON DELETE CASCADE,
  planned_diet TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS meal_record (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES care_plan_item(id),
  occurred_at INTEGER NOT NULL, recorded_at INTEGER NOT NULL DEFAULT(unixepoch()),
  status TEXT NOT NULL CHECK(status IN ('provided','not_provided','not_applicable')),
  actual_diet TEXT, actual_help TEXT, intake TEXT, reason TEXT, observation TEXT, action_taken TEXT,
  performer TEXT REFERENCES staff(google_sub), recorder TEXT NOT NULL REFERENCES staff(google_sub),
  CHECK ((status='provided' AND actual_diet IS NOT NULL AND actual_help IS NOT NULL AND intake IS NOT NULL AND performer IS NOT NULL)
    OR (status!='provided' AND reason IS NOT NULL AND actual_diet IS NULL AND actual_help IS NULL AND intake IS NULL AND performer IS NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS meal_item_time ON meal_record(item_id,occurred_at);
CREATE TABLE IF NOT EXISTS outing (
  id INTEGER PRIMARY KEY,
  admission_id INTEGER NOT NULL REFERENCES admission(id),
  kind TEXT NOT NULL CHECK(kind IN ('outing','overnight')),
  departed_at INTEGER NOT NULL,
  departed_by TEXT NOT NULL REFERENCES staff(google_sub),
  returned_at INTEGER CHECK(returned_at >= departed_at),
  returned_by TEXT REFERENCES staff(google_sub),
  CHECK((returned_at IS NULL) = (returned_by IS NULL))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS outing_open ON outing(admission_id) WHERE returned_at IS NULL;
CREATE INDEX IF NOT EXISTS outing_departure ON outing(admission_id,departed_at);
INSERT OR IGNORE INTO role_permission VALUES ('admissions_clerk','outing.write'),('care_worker','outing.write');
CREATE TABLE IF NOT EXISTS consultation (
  id INTEGER PRIMARY KEY,
  resident_id INTEGER NOT NULL REFERENCES resident(id),
  occurred_at INTEGER NOT NULL,
  participant TEXT NOT NULL CHECK(participant IN ('resident','guardian')),
  summary TEXT NOT NULL,
  follow_up TEXT,
  recorder TEXT NOT NULL REFERENCES staff(google_sub)
) STRICT;
CREATE INDEX IF NOT EXISTS consultation_date ON consultation(occurred_at);
INSERT OR IGNORE INTO role_permission VALUES
 ('admissions_clerk','consultation.write'), ('admissions_clerk','consultation.read'),
 ('assessor','consultation.write'), ('assessor','consultation.read');
CREATE TABLE IF NOT EXISTS pc_record (
  id INTEGER PRIMARY KEY,
  menu_code TEXT NOT NULL,
  record_date TEXT NOT NULL,
  resident_id INTEGER REFERENCES resident(id),
  staff_id TEXT REFERENCES staff(google_sub),
  values_json TEXT NOT NULL CHECK(json_valid(values_json) AND json_type(values_json)='object'),
  recorder TEXT NOT NULL REFERENCES staff(google_sub),
  recorded_at INTEGER NOT NULL DEFAULT(unixepoch()),
  CHECK(resident_id IS NULL OR staff_id IS NULL)
) STRICT;
CREATE INDEX IF NOT EXISTS pc_record_menu_date ON pc_record(menu_code,record_date,id);
INSERT OR IGNORE INTO role_permission VALUES
 ('admissions_clerk','pc.admissions.read'),
 ('admissions_clerk','pc.admissions.write'),
 ('admissions_clerk','workspace.access'),
 ('assessor','workspace.access'),
 ('care_worker','pc.care.read'),
 ('care_worker','pc.care.write'),
 ('care_worker','workspace.access'),
 ('pc_admissions','pc.admissions.read'),
 ('pc_admissions','pc.admissions.write'),
 ('pc_admissions','workspace.access'),
 ('pc_admissions_viewer','pc.admissions.read'),
 ('pc_admissions_viewer','workspace.access'),
 ('pc_billing','pc.billing.read'),
 ('pc_billing','pc.billing.write'),
 ('pc_billing','workspace.access'),
 ('pc_billing_viewer','pc.billing.read'),
 ('pc_billing_viewer','workspace.access'),
 ('pc_care','pc.care.read'),
 ('pc_care','pc.care.write'),
 ('pc_care','workspace.access'),
 ('pc_care_viewer','pc.care.read'),
 ('pc_care_viewer','workspace.access'),
 ('pc_casework','pc.casework.read'),
 ('pc_casework','pc.casework.write'),
 ('pc_casework','workspace.access'),
 ('pc_casework_viewer','pc.casework.read'),
 ('pc_casework_viewer','workspace.access'),
 ('pc_demo','pc.admissions.read'),
 ('pc_demo','pc.admissions.write'),
 ('pc_demo','pc.billing.read'),
 ('pc_demo','pc.billing.write'),
 ('pc_demo','pc.care.read'),
 ('pc_demo','pc.care.write'),
 ('pc_demo','pc.casework.read'),
 ('pc_demo','pc.casework.write'),
 ('pc_demo','pc.facility.read'),
 ('pc_demo','pc.facility.write'),
 ('pc_infection','workspace.access'),('pc_infection','pc.infection.read'),('pc_infection','pc.infection.write'),
 ('pc_infection_viewer','workspace.access'),('pc_infection_viewer','pc.infection.read'),
 ('pc_demo','pc.infection.read'),('pc_demo','pc.infection.write'),
 ('pc_demo','pc.family.read'),
 ('pc_demo','pc.family.write'),
 ('pc_demo','pc.nursing.read'),
 ('pc_demo','pc.nursing.write'),
 ('pc_demo','pc.operations.read'),
 ('pc_demo','pc.operations.write'),
 ('pc_demo','pc.payroll.read'),
 ('pc_demo','pc.payroll.write'),
 ('pc_demo','pc.personnel.read'),
 ('pc_demo','pc.personnel.write'),
 ('pc_demo','pc.program.read'),
 ('pc_demo','pc.program.write'),
 ('pc_demo','pc.rehab.read'),
 ('pc_demo','pc.rehab.write'),
 ('pc_demo','workspace.access'),
 ('pc_facility','pc.facility.read'),
 ('pc_facility','pc.facility.write'),
 ('pc_facility','workspace.access'),
 ('pc_facility_viewer','pc.facility.read'),
 ('pc_facility_viewer','workspace.access'),
 ('pc_family','pc.family.read'),
 ('pc_family','pc.family.write'),
 ('pc_family','workspace.access'),
 ('pc_family_viewer','pc.family.read'),
 ('pc_family_viewer','workspace.access'),
 ('pc_nursing','pc.nursing.read'),
 ('pc_nursing','pc.nursing.write'),
 ('pc_nursing','workspace.access'),
 ('pc_nursing_viewer','pc.nursing.read'),
 ('pc_nursing_viewer','workspace.access'),
 ('pc_operations','pc.operations.read'),
 ('pc_operations','pc.operations.write'),
 ('pc_operations','workspace.access'),
 ('pc_operations_viewer','pc.operations.read'),
 ('pc_operations_viewer','workspace.access'),
 ('pc_payroll','pc.payroll.read'),
 ('pc_payroll','pc.payroll.write'),
 ('pc_payroll','workspace.access'),
 ('pc_payroll_viewer','pc.payroll.read'),
 ('pc_payroll_viewer','workspace.access'),
 ('pc_personnel','pc.personnel.read'),
 ('pc_personnel','pc.personnel.write'),
 ('pc_personnel','workspace.access'),
 ('pc_personnel_viewer','pc.personnel.read'),
 ('pc_personnel_viewer','workspace.access'),
 ('pc_program','pc.program.read'),
 ('pc_program','pc.program.write'),
 ('pc_program','workspace.access'),
 ('pc_program_viewer','pc.program.read'),
 ('pc_program_viewer','workspace.access'),
 ('pc_rehab','pc.rehab.read'),
 ('pc_rehab','pc.rehab.write'),
 ('pc_rehab','workspace.access'),
 ('pc_rehab_viewer','pc.rehab.read'),
 ('pc_rehab_viewer','workspace.access'),
 ('plan_editor','workspace.access'),
 ('plan_manager','workspace.access'),
 ('viewer','workspace.access');
CREATE TABLE IF NOT EXISTS admission_file (
  id INTEGER PRIMARY KEY,
  resident_id INTEGER NOT NULL REFERENCES resident(id),
  admission_id INTEGER REFERENCES admission(id),
  plan_id INTEGER REFERENCES care_plan_version(id),
  kind TEXT NOT NULL CHECK(kind IN ('eligibility','guardian','contract','plan_explanation','external')),
  predecessor_id INTEGER UNIQUE REFERENCES admission_file(id),
  metadata TEXT NOT NULL CHECK(json_valid(metadata)),
  created_by TEXT NOT NULL REFERENCES staff(google_sub),
  created_at INTEGER NOT NULL DEFAULT(unixepoch())
) STRICT;
CREATE INDEX IF NOT EXISTS admission_file_resident ON admission_file(resident_id,id);
CREATE TABLE IF NOT EXISTS admission_file_event (
  id INTEGER PRIMARY KEY,
  file_id INTEGER NOT NULL REFERENCES admission_file(id),
  revision INTEGER NOT NULL CHECK(revision>0),
  stage TEXT NOT NULL,
  occurred_on TEXT NOT NULL,
  actor TEXT NOT NULL REFERENCES staff(google_sub),
  evidence TEXT NOT NULL,
  note TEXT,
  recorded_at INTEGER NOT NULL DEFAULT(unixepoch()),
  UNIQUE(file_id,revision)
) STRICT;

CREATE TABLE IF NOT EXISTS care_day_review (
 id INTEGER PRIMARY KEY,resident_id INTEGER NOT NULL REFERENCES resident(id),day TEXT NOT NULL,version INTEGER NOT NULL,
 source_hash TEXT NOT NULL,source_json TEXT NOT NULL CHECK(json_valid(source_json)),draft TEXT NOT NULL,note TEXT NOT NULL,
 signer TEXT NOT NULL REFERENCES staff(google_sub),reason TEXT,created_at INTEGER NOT NULL DEFAULT(unixepoch()),UNIQUE(resident_id,day,version)
) STRICT;
CREATE TABLE IF NOT EXISTS care_month_report (
 id INTEGER PRIMARY KEY,resident_id INTEGER NOT NULL REFERENCES resident(id),month TEXT NOT NULL,version INTEGER NOT NULL,
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),reviewer TEXT NOT NULL REFERENCES staff(google_sub),
 reason TEXT,created_at INTEGER NOT NULL DEFAULT(unixepoch()),UNIQUE(resident_id,month,version)
) STRICT;
CREATE TABLE IF NOT EXISTS report_delivery (
 id INTEGER PRIMARY KEY,report_id INTEGER NOT NULL REFERENCES care_month_report(id),recipient TEXT NOT NULL,day TEXT NOT NULL,
 evidence TEXT NOT NULL,reason TEXT,actor TEXT NOT NULL REFERENCES staff(google_sub),created_at INTEGER NOT NULL DEFAULT(unixepoch())
) STRICT;
INSERT OR IGNORE INTO role_permission VALUES
 ('care_worker','day_review.write'),('pc_care','day_review.write'),('pc_demo','day_review.write'),
 ('pc_demo','month_review.write'),('plan_manager','month_review.write');
CREATE TABLE IF NOT EXISTS resident_import_batch (
 id INTEGER PRIMARY KEY,
 source TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('preview','confirmed')),
 data_json TEXT NOT NULL CHECK(json_valid(data_json)),
 preview_json TEXT NOT NULL CHECK(json_valid(preview_json)),
 result_json TEXT CHECK(json_valid(result_json)),
 created_by TEXT NOT NULL REFERENCES staff(google_sub),
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 confirmed_by TEXT REFERENCES staff(google_sub),
 confirmed_at INTEGER
) STRICT;
CREATE TABLE IF NOT EXISTS resident_import_key (
 source TEXT NOT NULL,
 source_key TEXT NOT NULL,
 resident_id INTEGER NOT NULL REFERENCES resident(id),
 batch_id INTEGER NOT NULL REFERENCES resident_import_batch(id),
 PRIMARY KEY(source,source_key),
 UNIQUE(source,resident_id)
) STRICT;
INSERT OR IGNORE INTO role_permission VALUES
 ('pc_migration','pc.migration.read'),('pc_migration','pc.migration.write'),
 ('pc_demo','pc.migration.read'),('pc_demo','pc.migration.write');

CREATE TABLE IF NOT EXISTS pc_record_revision (
 record_id INTEGER NOT NULL REFERENCES pc_record(id),revision INTEGER NOT NULL,
 prior_json TEXT NOT NULL CHECK(json_valid(prior_json)),revised_json TEXT NOT NULL CHECK(json_valid(revised_json)),
 reason TEXT NOT NULL,actor TEXT NOT NULL REFERENCES staff(google_sub),recorded_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(record_id,revision)
) STRICT;
INSERT OR IGNORE INTO role_permission VALUES ('pc_demo','care.correct'),('pc_demo','care.proxy'),
 ('pc_supervisor','care.correct'),('pc_supervisor','care.proxy');
CREATE TABLE IF NOT EXISTS import_reference_key (
 source TEXT NOT NULL,
 entity TEXT NOT NULL CHECK(entity IN ('staff','institution','item','form')),
 source_key TEXT NOT NULL,
 target_key TEXT NOT NULL,
 staff_id TEXT REFERENCES staff(google_sub),
 record_id INTEGER REFERENCES pc_record(id),
 template_id INTEGER REFERENCES assessment_template_version(id),
 batch_id INTEGER NOT NULL REFERENCES resident_import_batch(id),
 PRIMARY KEY(source,entity,source_key),
 UNIQUE(source,entity,target_key),
 CHECK((entity='staff' AND staff_id=target_key AND record_id IS NULL AND template_id IS NULL) OR
       (entity IN ('institution','item') AND staff_id IS NULL AND CAST(record_id AS TEXT)=target_key AND template_id IS NULL) OR
       (entity='form' AND staff_id IS NULL AND record_id IS NULL AND CAST(template_id AS TEXT)=target_key)),
 CHECK((staff_id IS NOT NULL)+(record_id IS NOT NULL)+(template_id IS NOT NULL)=1)
) STRICT;

CREATE TABLE IF NOT EXISTS family_document_share (
  id INTEGER PRIMARY KEY,
  resident_id INTEGER NOT NULL REFERENCES resident(id),
  grant_id INTEGER NOT NULL REFERENCES pc_record(id),
  report_id INTEGER NOT NULL REFERENCES care_month_report(id),
  account TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  link_digest TEXT NOT NULL UNIQUE,
  proof_digest TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT(unixepoch()),
  created_by TEXT NOT NULL REFERENCES staff(google_sub),
  revoked_at INTEGER,
  revoked_by TEXT REFERENCES staff(google_sub),
  revoke_reason TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS family_document_view (
  id INTEGER PRIMARY KEY,
  share_id INTEGER NOT NULL REFERENCES family_document_share(id),
  request_key TEXT NOT NULL,
  viewed_at INTEGER NOT NULL DEFAULT(unixepoch()),
  UNIQUE(share_id,request_key)
) STRICT;

CREATE TABLE IF NOT EXISTS care_review_note (
 review_id INTEGER PRIMARY KEY REFERENCES care_day_review(id),
 layout TEXT NOT NULL, proposal TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS care_review_exception (
 review_id INTEGER PRIMARY KEY REFERENCES care_day_review(id),approver TEXT NOT NULL REFERENCES staff(google_sub),reason TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS form_approval (
  template_id INTEGER PRIMARY KEY REFERENCES assessment_template_version(id),
  predecessor_id INTEGER UNIQUE REFERENCES assessment_template_version(id),
  approved_on TEXT NOT NULL,
  effective_on TEXT NOT NULL,
  authority TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  installed_by TEXT NOT NULL REFERENCES staff(google_sub),
  installed_at INTEGER NOT NULL DEFAULT(unixepoch())
) STRICT;
INSERT OR IGNORE INTO role_permission VALUES
 ('form_manager','care.read'),('form_manager','forms.install'),('pc_demo','forms.install');

CREATE TABLE IF NOT EXISTS local_demo_setup (
 staff_id TEXT PRIMARY KEY REFERENCES staff(google_sub),
 initialized_at INTEGER NOT NULL DEFAULT(unixepoch())
) STRICT;
CREATE TABLE IF NOT EXISTS assessment_amendment (
 assessment_id INTEGER PRIMARY KEY REFERENCES assessment(id),
 prior_id INTEGER NOT NULL UNIQUE REFERENCES assessment(id),reason TEXT NOT NULL,actor TEXT NOT NULL REFERENCES staff(google_sub),
 created_at INTEGER NOT NULL DEFAULT(unixepoch())
) STRICT;
CREATE TABLE IF NOT EXISTS assessment_answer_revision (
 assessment_id INTEGER NOT NULL REFERENCES assessment(id),item_code TEXT NOT NULL,revision INTEGER NOT NULL,
 prior_value TEXT NOT NULL,prior_score REAL,value TEXT NOT NULL,score REAL,reason TEXT NOT NULL,actor TEXT NOT NULL REFERENCES staff(google_sub),
 recorded_at INTEGER NOT NULL DEFAULT(unixepoch()),PRIMARY KEY(assessment_id,item_code,revision)
) STRICT;
CREATE TABLE IF NOT EXISTS meal_attribution (
  meal_id INTEGER PRIMARY KEY REFERENCES meal_record(id),
  proxy_reason TEXT NOT NULL CHECK(length(trim(proxy_reason))>0)
) STRICT;
CREATE TABLE IF NOT EXISTS meal_correction (
  id INTEGER PRIMARY KEY,
  meal_id INTEGER NOT NULL REFERENCES meal_record(id),
  revision INTEGER NOT NULL CHECK(revision>1),
  previous_json TEXT NOT NULL CHECK(json_valid(previous_json)),
  actual_json TEXT NOT NULL CHECK(json_valid(actual_json)),
  reason TEXT NOT NULL CHECK(length(trim(reason))>0),
  corrected_by TEXT NOT NULL REFERENCES staff(google_sub),
  corrected_at INTEGER NOT NULL DEFAULT(unixepoch()),
  UNIQUE(meal_id,revision)
) STRICT;
CREATE VIEW IF NOT EXISTS effective_meal_record AS
SELECT m.id,m.item_id,m.occurred_at,m.recorded_at,m.recorder,
  CASE WHEN c.id IS NULL THEN m.status ELSE c.actual_json->>'status' END AS status,
  CASE WHEN c.id IS NULL THEN m.actual_diet ELSE c.actual_json->>'actualDiet' END AS actual_diet,
  CASE WHEN c.id IS NULL THEN m.actual_help ELSE c.actual_json->>'actualHelp' END AS actual_help,
  CASE WHEN c.id IS NULL THEN m.intake ELSE c.actual_json->>'intake' END AS intake,
  CASE WHEN c.id IS NULL THEN m.reason ELSE c.actual_json->>'reason' END AS reason,
  CASE WHEN c.id IS NULL THEN m.observation ELSE c.actual_json->>'observation' END AS observation,
  CASE WHEN c.id IS NULL THEN m.action_taken ELSE c.actual_json->>'actionTaken' END AS action_taken,
  CASE WHEN c.id IS NULL THEN m.performer ELSE c.actual_json->>'performer' END AS performer,
  CASE WHEN c.id IS NULL THEN a.proxy_reason ELSE c.actual_json->>'proxyReason' END AS proxy_reason,
  COALESCE(c.revision,1) AS revision
FROM meal_record m LEFT JOIN meal_attribution a ON a.meal_id=m.id
LEFT JOIN meal_correction c ON c.id=(SELECT n.id FROM meal_correction n WHERE n.meal_id=m.id ORDER BY n.revision DESC LIMIT 1);

COMMIT;
CREATE TABLE IF NOT EXISTS capture_grant (
  digest TEXT PRIMARY KEY, resident_id INTEGER NOT NULL REFERENCES resident(id),
  issuer TEXT NOT NULL REFERENCES staff(google_sub), expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS resident_photo (
  photo_id TEXT PRIMARY KEY, resident_id INTEGER NOT NULL REFERENCES resident(id),
  grant_digest TEXT NOT NULL, actor TEXT NOT NULL REFERENCES staff(google_sub),
  request_key TEXT NOT NULL, checksum TEXT NOT NULL, object_key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL, ready INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT(unixepoch()),
  UNIQUE(grant_digest,request_key)
) STRICT;
CREATE INDEX IF NOT EXISTS resident_photo_list ON resident_photo(resident_id,ready,created_at);
INSERT OR IGNORE INTO role_permission VALUES ('admissions_clerk','evidence.capture'),('care_worker','evidence.capture'),('assessor','evidence.capture');
