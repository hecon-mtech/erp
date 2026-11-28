import {db} from '#lib/server/db.ts';
import {query} from '#lib/server/care/http.ts';
import {CareError,id} from '#lib/server/care/input.ts';

export const GET=query(({params})=>{
  const residentId=id(params.residentId);
  const store=db();
  const resident=store.prepare('SELECT id,name,birth_date AS birthDate FROM resident WHERE id=?').get(residentId);
  if(!resident)throw new CareError(404,'resident_not_found','수급자를 찾을 수 없습니다.');
  const stays=store.prepare(`SELECT id AS admissionId,admitted_at AS admittedAt,discharged_at AS dischargedAt
    FROM admission WHERE resident_id=? ORDER BY admitted_at DESC,id DESC`).all(residentId);
  const rooms=store.prepare(`SELECT a.id AS admissionId,r.room_name AS roomName,r.effective_at AS effectiveAt
    FROM room_assignment r JOIN admission a ON a.id=r.admission_id WHERE a.resident_id=?
    ORDER BY r.effective_at DESC,a.id DESC`).all(residentId);
  const grades=store.prepare(`SELECT effective_on AS effectiveOn,valid_until AS validUntil,grade
    FROM recognition WHERE resident_id=? ORDER BY effective_on DESC`).all(residentId);
  return {resident,stays,rooms,grades};
});
