import type { SQLInputValue } from 'node:sqlite';
import { requirePermission } from './permissions.ts';
import { applicableForm } from './form-install.ts';
import { db } from '../db.ts';
import { CareError, day, invalid, text } from './input.ts';

type Fields = Record<string, unknown>;
type Row = ReturnType<ReturnType<ReturnType<typeof db>['prepare']>['all']>[number];
const all = (sql: string, ...args: SQLInputValue[]) =>
  db()
    .prepare(sql)
    .all(...args);
const run = (sql: string, ...args: SQLInputValue[]) =>
  db()
    .prepare(sql)
    .run(...args);
function one(sql: string, ...args: SQLInputValue[]) {
  const row = db()
    .prepare(sql)
    .get(...args);
  if (!row) throw new CareError(404, 'not_found', '요청한 자료를 찾을 수 없습니다.');
  return row;
}
function conflict(message: string): never {
  throw new CareError(409, 'conflict', message);
}
function role(actor: string, required: string) {
  if (!db().prepare('SELECT 1 FROM staff_role WHERE staff_id=? AND role=?').get(actor, required))
    throw new CareError(403, 'role_required', required + ' 권한이 필요합니다.');
}
function canAssess(actor: string, templateId: number) {
  if (
    !db()
      .prepare(
        'SELECT 1 FROM assessment_template_item i JOIN staff_role r ON r.role=i.required_role WHERE r.staff_id=? AND i.template_id=?'
      )
      .get(actor, templateId)
  )
    throw new CareError(403, 'role_required', '이 평가에 배정된 직종 권한이 필요합니다.');
}
// Check the target with current roles, even when returning a past receipt.
export function authorizeAssessment(
  operation: string | null,
  assessmentId: string | undefined,
  fields: Fields,
  actor: string
) {
  if (operation === 'assessment.create') {
    canAssess(actor, positive(fields.templateVersionId, 'templateVersionId'));
    return;
  }
  if (operation !== 'assessment.answer' && operation !== 'assessment.complete') return;
  const assessment = one(
    'SELECT template_id FROM assessment WHERE id=?',
    positive(Number(assessmentId), 'assessmentId')
  );
  canAssess(actor, Number(assessment.template_id));
  if (operation === 'assessment.answer') {
    if (!Array.isArray(fields.answers) || !fields.answers.length) invalid('answers');
    for (const answer of fields.answers) {
      const code = text(object(answer).itemCode, 'itemCode');
      const item = one(
        'SELECT required_role FROM assessment_template_item WHERE template_id=? AND item_code=?',
        assessment.template_id,
        code
      );
      role(actor, String(item.required_role));
    }
  }
}
function editable(row: Row, fields: Fields) {
  if (row.status !== 'draft') conflict('확정된 기록입니다.');
  const expected = positive(fields.expectedRevision, 'expectedRevision');
  if (row.revision !== expected)
    conflict('최신 수정 차수는 ' + row.revision + '입니다. 다시 조회해 주세요.');
}
function positive(v: unknown, key: string) {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1) invalid(key);
  return v;
}
function object(v: unknown): Fields {
  if (!v || typeof v !== 'object' || Array.isArray(v)) invalid('item');
  return v as Fields;
}
function withinAdmission(admissionId: number, date: string) {
  const row = one(
    "SELECT date(admitted_at,'unixepoch','+9 hours') AS start,date(discharged_at,'unixepoch','+9 hours') AS end FROM admission WHERE id=?",
    admissionId
  );
  if (date < String(row.start) || (row.end !== null && date > String(row.end)))
    conflict('입소 이용기간 밖의 날짜입니다.');
}
export function templates() {
  return all('SELECT t.*,a.effective_on AS effectiveOn FROM assessment_template_version t LEFT JOIN form_approval a ON a.template_id=t.id ORDER BY t.id');
}
export function template(id: number) {
  return {
    ...one('SELECT * FROM assessment_template_version WHERE id=?', id),
    category: db().prepare('SELECT category FROM basic_assessment_category WHERE template_id=?').get(id)?.category??null,
    approval: db().prepare('SELECT predecessor_id AS previousTemplateId,approved_on AS approvedOn,effective_on AS effectiveOn,authority,source_ref AS sourceRef,installed_by AS installedBy FROM form_approval WHERE template_id=?').get(id)??null,
    items: all('SELECT * FROM assessment_template_item WHERE template_id=? ORDER BY item_code', id)
  };
}
export function assessments(admissionId: number, type: string | null) {
  one('SELECT id FROM admission WHERE id=?', admissionId);
  if (type !== null && !['basic', 'needs', 'outcome', 'case_followup'].includes(type)) invalid('type');
  return all(
    `SELECT a.*,t.assessment_type FROM assessment a JOIN assessment_template_version t ON a.template_id=t.id
    WHERE admission_id=? AND (? IS NULL OR t.assessment_type=?) ORDER BY assessed_on DESC,a.id DESC`,
    admissionId,
    type,
    type
  );
}
export function assessment(id: number) {
  const base = one('SELECT * FROM assessment WHERE id=?', id);
  const answers = all(
    'SELECT item_code,value_json,raw_score,author_id,recorded_at FROM assessment_answer WHERE assessment_id=?',
    id
  ).map(({ value_json, ...row }) => ({ ...row, value: JSON.parse(String(value_json)) }));
  const missing = all(
    `SELECT item_code,required_role,prompt FROM assessment_template_item i WHERE template_id=? AND required=1
    AND NOT EXISTS(SELECT 1 FROM assessment_answer a WHERE a.assessment_id=? AND a.item_code=i.item_code) ORDER BY item_code`,
    base.template_id,
    id
  );
  const amendment=db().prepare('SELECT prior_id AS priorId,reason FROM assessment_amendment WHERE assessment_id=?').get(id);
  const history=all('SELECT item_code,revision,prior_value,prior_score,value,score,reason,actor,recorded_at FROM assessment_answer_revision WHERE assessment_id=? ORDER BY revision,item_code',id);
  return { ...base, answers, missing,amendment:amendment??null,history };
}
export function createAssessment(admissionId: number, f: Fields, actor: string) {
  const form = positive(f.templateVersionId, 'templateVersionId');
  const date = day(f.assessedOn, 'assessedOn');
  withinAdmission(admissionId,date);
  one('SELECT id FROM assessment_template_version WHERE id=?', form);
  applicableForm(form,date);
  canAssess(actor, form);
  const prior=f.priorAssessmentId==null?null:positive(f.priorAssessmentId,'이전 평가 번호');
  if(prior!==null){
    const previous=one('SELECT * FROM assessment WHERE id=?',prior);
    if(previous.status!=='complete'||previous.template_id!==form||previous.admission_id!==admissionId||previous.assessed_on!==date)
      conflict('같은 입소 건·양식·평가일의 완료 평가를 선택해 주세요.');
    if(db().prepare('SELECT 1 FROM assessment_amendment WHERE prior_id=?').get(prior))conflict('이미 정정 차수가 있습니다.');
    text(f.changeReason,'정정 사유');
  }
  const result = run(
    "INSERT INTO assessment(admission_id,template_id,assessed_on,status,author_id) VALUES (?,?,?,'draft',?)",
    admissionId,
    form,
    date,
    actor
  );
  if(prior!==null)run('INSERT INTO assessment_amendment(assessment_id,prior_id,reason,actor) VALUES (?,?,?,?)',result.lastInsertRowid,prior,String(f.changeReason),actor);
  return { assessmentId: Number(result.lastInsertRowid), revision: 1 };
}
export function saveAssessment(id: number, f: Fields, actor: string, complete: boolean) {
  const a = one('SELECT * FROM assessment WHERE id=?', id);
  editable(a, f);
  canAssess(actor, Number(a.template_id));
  if (complete) {
    const missing = assessment(id).missing;
    if (missing.length) conflict('필수 응답 누락: ' + missing.map((x) => x.item_code).join(', '));
    run(
      "UPDATE assessment SET status='complete',completed_by=?,completed_at=unixepoch(),revision=revision+1 WHERE id=?",
      actor,
      id
    );
  } else {
    if (!Array.isArray(f.answers) || !f.answers.length) invalid('answers');
    for (const input of f.answers) {
      const v = object(input),
        code = text(v.itemCode, 'itemCode');
      const item = one(
        'SELECT * FROM assessment_template_item WHERE template_id=? AND item_code=?',
        a.template_id,
        code
      );
      role(actor, String(item.required_role));
      if (
        typeof v.value !== (item.value_type === 'text' ? 'string' : item.value_type) ||
        (typeof v.value === 'string' && !v.value.trim())
      )
        invalid('value');
      if (v.rawScore != null && (typeof v.rawScore !== 'number' || !Number.isFinite(v.rawScore)))
        invalid('rawScore');
      const prior=db().prepare('SELECT value_json,raw_score FROM assessment_answer WHERE assessment_id=? AND item_code=?').get(id,code);
      const score=v.rawScore==null?null:Number(v.rawScore),value=JSON.stringify(v.value);
      if(prior && (prior.value_json!==value||prior.raw_score!==score)){
        run('INSERT INTO assessment_answer_revision(assessment_id,item_code,revision,prior_value,prior_score,value,score,reason,actor) VALUES (?,?,?,?,?,?,?,?,?)',
          id,code,Number(a.revision)+1,prior.value_json,prior.raw_score,value,score,text(f.changeReason,'수정 사유'),actor);
      }
      run(
        `INSERT INTO assessment_answer(assessment_id,template_id,item_code,value_json,raw_score,author_id) VALUES (?,?,?,?,?,?)
        ON CONFLICT(assessment_id,item_code) DO UPDATE SET value_json=excluded.value_json,raw_score=excluded.raw_score,author_id=excluded.author_id,recorded_at=unixepoch()`,
        id,
        a.template_id,
        code,
        JSON.stringify(v.value),
        (v.rawScore as number) ?? null,
        actor
      );
    }
    run('UPDATE assessment SET revision=revision+1 WHERE id=?', id);
  }
  return assessment(id);
}
export function plan(id: number) {
  const base = one('SELECT * FROM care_plan_version WHERE id=?', id);
  return {
    ...base,
    id,
    items: all('SELECT i.*,m.planned_diet FROM care_plan_item i LEFT JOIN care_plan_meal m ON m.item_id=i.id WHERE i.plan_id=? ORDER BY i.id', id),
    assessmentIds: all(
      'SELECT assessment_id FROM care_plan_evidence WHERE plan_id=? ORDER BY assessment_id',
      id
    ).map((r) => r.assessment_id)
  };
}
export function effective(admissionId: number, date: string) {
  day(date, 'date');
  const stay = one(
    "SELECT date(discharged_at-1,'unixepoch','+9 hours') AS last_day FROM admission WHERE id=?",
    admissionId
  );
  const hit = db()
    .prepare(
      `
    WITH periods AS (
      SELECT id,effective_from,effective_until,
        date(lead(effective_from) OVER (ORDER BY effective_from),'-1 day') AS before_next
      FROM care_plan_version WHERE admission_id=? AND status='confirmed'
    )
    SELECT id,effective_from,CASE
      WHEN effective_until IS NULL THEN before_next
      WHEN before_next IS NULL THEN effective_until
      ELSE min(effective_until,before_next) END AS through
    FROM periods WHERE effective_from<=? ORDER BY effective_from DESC LIMIT 1
  `
    )
    .get(admissionId, date);
  const ends = [hit?.through, stay.last_day]
    .filter((end): end is string => typeof end === 'string')
    .sort();
  const through = ends[0] ?? null;
  if (!hit || (through !== null && through < date)) return { date, plan: null, applicablePeriod: null };
  const result = plan(Number(hit.id));
  return {
    date,
    applicablePeriod: { from: hit.effective_from, through },
    plan: {
      ...result,
      items: result.items.filter(
        (i) =>
          String(i.effective_from) <= date &&
          (i.effective_until === null || String(i.effective_until) >= date)
      )
    }
  };
}
function evidence(id: number, admissionId: number, ids: unknown) {
  if (!Array.isArray(ids)) invalid('assessmentIds');
  run('DELETE FROM care_plan_evidence WHERE plan_id=?', id);
  for (const value of new Set(ids)) {
    const a = one(
      'SELECT admission_id,status FROM assessment WHERE id=?',
      positive(value, 'assessmentIds')
    );
    if (a.admission_id !== admissionId || a.status !== 'complete')
      conflict('같은 입소 건의 완료된 평가만 연결할 수 있습니다.');
    run('INSERT INTO care_plan_evidence VALUES (?,?)', id, value);
  }
}
export function createPlan(admissionId: number, f: Fields, actor: string) {
  requirePermission(actor, 'plan.write');
  const start = day(f.effectiveFrom, 'effectiveFrom');
  withinAdmission(admissionId, start);
  const end = f.effectiveUntil == null ? null : day(f.effectiveUntil, 'effectiveUntil');
  if (end && end < start) invalid('effectiveUntil');
  const prev = f.previousVersionId == null ? null : positive(f.previousVersionId, 'previousVersionId');
  const latest = db()
    .prepare(
      "SELECT id FROM care_plan_version WHERE admission_id=? AND status='confirmed' ORDER BY effective_from DESC LIMIT 1"
    )
    .get(admissionId);
  if ((latest?.id ?? null) !== prev)
    conflict('가장 최근 확정 계획 ID를 previousVersionId로 지정해 주세요.');
  const reason = prev ? text(f.changeReason, 'changeReason') : null;
  const no = Number(
    one(
      'SELECT COALESCE(MAX(version_no),0)+1 AS n FROM care_plan_version WHERE admission_id=?',
      admissionId
    ).n
  );
  const id = Number(
    run(
      "INSERT INTO care_plan_version(admission_id,version_no,previous_id,status,effective_from,effective_until,change_reason,author_id) VALUES (?,?,?,'draft',?,?,?,?)",
      admissionId,
      no,
      prev,
      start,
      end,
      reason,
      actor
    ).lastInsertRowid
  );
  if (f.assessmentIds !== undefined) evidence(id, admissionId, f.assessmentIds);
  return { planVersionId: id, versionNo: no, revision: 1 };
}
export function editPlan(id: number, f: Fields, actor: string) {
  requirePermission(actor, 'plan.write');
  const p = one('SELECT * FROM care_plan_version WHERE id=?', id);
  editable(p, f);
  if (f.assessmentIds === undefined && f.items === undefined) invalid('items 또는 assessmentIds');
  if (f.assessmentIds !== undefined) evidence(id, Number(p.admission_id), f.assessmentIds);
  if (f.items !== undefined) {
    if (!Array.isArray(f.items)) invalid('items');
    run('DELETE FROM care_plan_item WHERE plan_id=?', id);
    for (const input of f.items) {
      const i = object(input),
        start = day(i.effectiveFrom ?? p.effective_from, 'effectiveFrom');
      const end = i.effectiveUntil == null ? p.effective_until : day(i.effectiveUntil, 'effectiveUntil');
      if (
        start < String(p.effective_from) ||
        (end !== null && String(end) < start) ||
        (p.effective_until !== null && String(end) > String(p.effective_until))
      )
        invalid('항목 적용 기간');
      const time = text(i.scheduledTime, 'scheduledTime');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) invalid('scheduledTime');
      const item = run(
        'INSERT INTO care_plan_item(plan_id,service_code,assistance_level,frequency,count,scheduled_time,effective_from,effective_until,responsible_role,note) VALUES (?,?,?,?,?,?,?,?,?,?)',
        id,
        text(i.serviceCode, 'serviceCode'),
        text(i.assistanceLevel, 'assistanceLevel'),
        text(i.frequency, 'frequency'),
        positive(i.count, 'count'),
        time,
        start,
        end,
        text(i.responsibleRole, 'responsibleRole'),
        i.note == null ? null : text(i.note, 'note')
      );
      if (i.plannedDiet != null) run('INSERT INTO care_plan_meal VALUES (?,?)',item.lastInsertRowid,text(i.plannedDiet,'plannedDiet'));
    }
  }
  run('UPDATE care_plan_version SET revision=revision+1 WHERE id=?', id);
  return plan(id);
}
export function confirmPlan(id: number, f: Fields, actor: string) {
  requirePermission(actor, 'plan.confirm');
  const p = one('SELECT * FROM care_plan_version WHERE id=?', id);
  editable(p, f);
  withinAdmission(Number(p.admission_id), String(p.effective_from));
  if (!db().prepare('SELECT 1 FROM care_plan_item WHERE plan_id=?').get(id))
    conflict('계획 항목을 먼저 작성해 주세요.');
  if (!db().prepare('SELECT 1 FROM care_plan_evidence WHERE plan_id=?').get(id))
    conflict('근거 평가를 먼저 연결해 주세요.');
  const prev = db()
    .prepare(
      "SELECT * FROM care_plan_version WHERE admission_id=? AND status='confirmed' ORDER BY effective_from DESC LIMIT 1"
    )
    .get(p.admission_id);
  if ((prev?.id ?? null) !== p.previous_id)
    conflict('새 확정 계획이 있습니다. 최신 버전으로 변경 계획을 작성해 주세요.');
  if (prev) {
    if (String(prev.effective_from) >= String(p.effective_from))
      conflict('이전 계획 시작일 다음 날짜부터 적용할 수 있습니다.');
    const last = one("SELECT date(?,'-1 day') AS d", p.effective_from).d;
    if (prev.effective_until !== last && f.reviewPeriod !== true)
      conflict(
        '기간 검토 필요: 이전 계획 ' +
          prev.id +
          ' 종료 ' +
          (prev.effective_until ?? '미정') +
          ', 새 계획 시작 ' +
          p.effective_from +
          '. 겹침은 이전 계획을 ' +
          last +
          '까지 적용하고 공백은 보존합니다.'
      );
    // Preserve the original confirmed document; derive its effective end from the successor.
  }
  run(
    "UPDATE care_plan_version SET status='confirmed',confirmed_by=?,confirmed_at=unixepoch(),revision=revision+1 WHERE id=?",
    actor,
    id
  );
  return plan(id);
}
