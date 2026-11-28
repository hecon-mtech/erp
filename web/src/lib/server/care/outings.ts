import { db } from '../db.ts';
import { CareError, day, instant, invalid } from './input.ts';

type Fields = Record<string, unknown>;
function conflict(message: string): never {
  throw new CareError(409, 'outing_conflict', message);
}

export function depart(fields: Fields, actor: string) {
  const { admissionId, kind } = fields;
  if (typeof admissionId !== 'number' || !Number.isSafeInteger(admissionId) || admissionId < 1) invalid('입소 번호');
  if (kind !== 'outing' && kind !== 'overnight') invalid('외출 구분');
  const at = instant(fields.departedAt, '출발 시각');
  const store = db();
  const stay = store.prepare('SELECT admitted_at, discharged_at FROM admission WHERE id=?').get(admissionId);
  if (!stay) throw new CareError(404, 'admission_not_found', '입소 건을 찾을 수 없습니다.');
  if (at < Number(stay.admitted_at) || (stay.discharged_at !== null && at >= Number(stay.discharged_at)))
    conflict('입소 기간 안의 출발 시각을 입력해 주세요.');
  if (store.prepare('SELECT 1 FROM outing WHERE admission_id=? AND (returned_at IS NULL OR returned_at>?)').get(admissionId, at))
    conflict('기존 외출·외박 기록과 시간이 겹칩니다.');
  const result = store.prepare('INSERT INTO outing(admission_id,kind,departed_at,departed_by) VALUES (?,?,?,?)')
    .run(admissionId, kind, at, actor);
  return { outingId: Number(result.lastInsertRowid) };
}

export function returnFromOuting(outingId: number, fields: Fields, actor: string) {
  const at = instant(fields.returnedAt, '복귀 시각');
  const store = db();
  const row = store.prepare(`SELECT o.*,a.discharged_at FROM outing o JOIN admission a ON a.id=o.admission_id WHERE o.id=?`).get(outingId);
  if (!row) throw new CareError(404, 'outing_not_found', '외출·외박 건을 찾을 수 없습니다.');
  if (row.returned_at !== null) conflict('이미 복귀가 기록되어 있습니다.');
  if (at < Number(row.departed_at) || (row.discharged_at !== null && at > Number(row.discharged_at)))
    conflict('출발 이후 입소 기간 안의 복귀 시각을 입력해 주세요.');
  store.prepare('UPDATE outing SET returned_at=?,returned_by=? WHERE id=?').run(at, actor, outingId);
  return { outingId, returnedAt: at };
}

export function outings(date: unknown) {
  const start = instant(day(date,'조회일')+'T00:00:00+09:00','조회일');
  const rows = db().prepare(`SELECT o.id AS outingId,a.id AS admissionId,r.name,o.kind,
      o.departed_at AS departedAt,o.returned_at AS returnedAt
    FROM outing o JOIN admission a ON a.id=o.admission_id JOIN resident r ON a.resident_id=r.id
    WHERE o.departed_at<? AND (o.returned_at IS NULL OR o.returned_at>=?)
    ORDER BY o.departed_at DESC,o.id DESC`).all(start+86400,start);
  return { rows };
}
