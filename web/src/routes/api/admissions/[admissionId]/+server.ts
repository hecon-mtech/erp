import {db} from '#lib/server/db.ts';
import {query} from '#lib/server/care/http.ts';
import {CareError,id} from '#lib/server/care/input.ts';

export const GET=query(({params},at)=>{
  const admission=db().prepare(`SELECT a.id AS admissionId,r.id AS residentId,r.name,
    a.admitted_at AS admittedAt,a.discharged_at AS dischargedAt,
    CASE WHEN a.admitted_at>? THEN '입소 시각 전'
         WHEN a.discharged_at<=? THEN '퇴소' ELSE '입소 중' END AS status
    FROM admission a JOIN resident r ON r.id=a.resident_id WHERE a.id=?`)
    .get(at,at,id(params.admissionId));
  if(!admission)throw new CareError(404,'admission_not_found','해당 번호의 입소 건을 찾을 수 없습니다.');
  return {...admission,at};
});
