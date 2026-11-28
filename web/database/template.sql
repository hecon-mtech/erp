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
COMMIT;
