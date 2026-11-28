import { db } from '../db.ts';
import { CareError, day, instant, invalid, text } from './input.ts';

type Fields = Record<string, unknown>;

function conflict(message: string): never {
  throw new CareError(409, 'history_conflict', message);
}

function residentExists(id: number) {
  if (!db().prepare('SELECT 1 FROM resident WHERE id=?').get(id))
    throw new CareError(404, 'resident_not_found', '수급자를 찾을 수 없습니다.');
}

function admission(id: number) {
  const row = db().prepare('SELECT admitted_at, discharged_at FROM admission WHERE id=?').get(id);
  if (!row) throw new CareError(404, 'admission_not_found', '입소 건을 찾을 수 없습니다.');
  return row;
}

export function register(fields: Fields) {
  const name = text(fields.name, 'name');
  const birth = day(fields.birthDate, 'birthDate');
  const row = db().prepare('INSERT INTO resident(name,birth_date) VALUES (?,?)').run(name, birth);
  return { residentId: Number(row.lastInsertRowid) };
}

export function admit(residentId: number, fields: Fields) {
  residentExists(residentId);
  const at = instant(fields.admittedAt, 'admittedAt');
  if (db().prepare('SELECT 1 FROM admission WHERE resident_id=? AND (discharged_at IS NULL OR discharged_at>? OR admitted_at=?)').get(residentId, at, at))
    conflict('기존 입소 기간과 겹칩니다.');
  const row = db().prepare('INSERT INTO admission(resident_id,admitted_at) VALUES (?,?)').run(residentId, at);
  return { admissionId: Number(row.lastInsertRowid) };
}

export function validateDischarge(admissionId: number, dischargedAt: unknown) {
  const row = admission(admissionId);
  const at = instant(dischargedAt, '퇴소 일시');
  if (row.discharged_at !== null || at < Number(row.admitted_at)) conflict('퇴소 시각 또는 기존 퇴소 기록을 확인해 주세요.');
  if (db().prepare('SELECT 1 FROM room_assignment WHERE admission_id=? AND effective_at>=?').get(admissionId, at))
    conflict('퇴소 시각 이후에 생활실 배정 기록이 있습니다.');
  if (db().prepare(`SELECT 1 FROM meal_record m JOIN care_plan_item i ON i.id=m.item_id
    JOIN care_plan_version p ON p.id=i.plan_id WHERE p.admission_id=? AND m.occurred_at>=? LIMIT 1`).get(admissionId, at))
    conflict('퇴소 시각 이후에 식사 기록이 있습니다.');
  if (db().prepare('SELECT 1 FROM outing WHERE admission_id=? AND (returned_at IS NULL OR returned_at>?) LIMIT 1').get(admissionId, at))
    conflict('외출·외박의 복귀 기록과 퇴소 시각을 확인해 주세요.');
  return at;
}

export function discharge(admissionId: number, fields: Fields) {
  const at = validateDischarge(admissionId, fields.dischargedAt);
  db().prepare('UPDATE admission SET discharged_at=? WHERE id=?').run(at, admissionId);
  return { admissionId };
}

export function moveRoom(admissionId: number, fields: Fields) {
  const row = admission(admissionId);
  const at = instant(fields.effectiveAt, 'effectiveAt');
  const name = text(fields.roomName, 'roomName');
  if (at < Number(row.admitted_at) || (row.discharged_at !== null && at >= Number(row.discharged_at)))
    conflict('입소 기간 안에서만 생활실을 배정할 수 있습니다.');
  if (db().prepare('SELECT 1 FROM room_assignment WHERE admission_id=? AND effective_at=?').get(admissionId, at))
    conflict('같은 시각에 생활실 배정 기록이 있습니다.');
  db().prepare('INSERT INTO room_assignment(admission_id,effective_at,room_name) VALUES (?,?,?)').run(admissionId, at, name);
  return { admissionId, roomName: name };
}

export function changeGrade(residentId: number, fields: Fields) {
  residentExists(residentId);
  const start = day(fields.effectiveOn, 'effectiveOn');
  const end = day(fields.validUntil, 'validUntil');
  const grade = text(fields.grade, 'grade');
  if (end < start) invalid('validUntil');
  if (!['1','2','3','4','5','인지지원'].includes(grade)) invalid('grade');
  if (db().prepare('SELECT 1 FROM recognition WHERE resident_id=? AND effective_on BETWEEN ? AND ?').get(residentId, start, end))
    conflict('요청 기간에 이미 시작하는 등급 기록이 있습니다.');
  db().prepare("UPDATE recognition SET valid_until=date(?, '-1 day') WHERE resident_id=? AND effective_on<? AND valid_until>=?").run(start, residentId, start, start);
  db().prepare('INSERT INTO recognition(resident_id,effective_on,grade,valid_until) VALUES (?,?,?,?)').run(residentId, start, grade, end);
  return { residentId, grade, effectiveOn: start, validUntil: end };
}

export function residents(at: number, residentId?: number) {
  if (residentId !== undefined) residentExists(residentId);
  const rows = db().prepare(`
    SELECT r.id AS residentId, r.name, r.birth_date AS birthDate, a.id AS admissionId,
      CASE WHEN a.id IS NOT NULL THEN 'admitted'
           WHEN EXISTS (SELECT 1 FROM admission past WHERE past.resident_id=r.id AND past.discharged_at <= $at)
             THEN 'discharged' ELSE 'not_admitted' END AS status,
      (SELECT grade FROM recognition WHERE resident_id=r.id
        AND date($at,'unixepoch','+9 hours') BETWEEN effective_on AND valid_until
        ORDER BY effective_on DESC LIMIT 1) AS grade,
      (SELECT room_name FROM room_assignment WHERE admission_id=a.id AND effective_at <= $at
        ORDER BY effective_at DESC LIMIT 1) AS roomName
    FROM resident r LEFT JOIN admission a ON a.resident_id=r.id
      AND a.admitted_at <= $at AND (a.discharged_at IS NULL OR a.discharged_at > $at)
    WHERE ($id IS NULL OR r.id=$id) ORDER BY r.name,r.id
  `).all({ $at: at, $id: residentId ?? null });
  return { at: new Date(at * 1000).toISOString().replace('.000Z','Z'), residents: rows };
}
