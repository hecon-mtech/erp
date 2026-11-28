import {db} from '../db.ts';
import {day,instant,invalid} from '../care/input.ts';
import type {WorkspaceValues} from '../../pc/workspace-types.ts';

export function facilityDashboard(params:URLSearchParams) {
  const date=day(params.get('date'),'기준일');
  const start=instant(date+'T00:00:00+09:00','기준일'),end=start+86400;
  const now=Math.floor(Date.now()/1000);
  const at=params.has('at')?instant(params.get('at'),'기준 시각'):(now>=start && now<end?now:end-1);
  if(at<start || at>=end) invalid('기준일의 시각');
  const room=params.get('room')?.trim();
  const store=db();
  store.exec('BEGIN');
  try {
    const stays=store.prepare(`WITH events(kind,id,t) AS (
      SELECT '입소',id,admitted_at FROM admission WHERE admitted_at BETWEEN ? AND ?
      UNION ALL SELECT '퇴소',id,discharged_at FROM admission WHERE discharged_at BETWEEN ? AND ?
      UNION ALL SELECT '재원',id,? FROM admission WHERE admitted_at<=? AND (discharged_at IS NULL OR discharged_at>?)
    ) SELECT e.kind,a.id admissionId,r.id residentId,r.name,e.t at,
      (SELECT room_name FROM room_assignment WHERE admission_id=a.id AND effective_at<=e.t ORDER BY effective_at DESC LIMIT 1) AS room,
      EXISTS(SELECT 1 FROM outing WHERE admission_id=a.id AND departed_at<=e.t AND (returned_at IS NULL OR returned_at>e.t)) AS away
      FROM events e JOIN admission a ON e.id=a.id JOIN resident r ON r.id=a.resident_id ORDER BY e.t,a.id
    `).all(start,at,start,at,at,at,at).map(r=>({kind:String(r.kind),admissionId:Number(r.admissionId),residentId:Number(r.residentId),
      name:String(r.name),room:r.room===null?null:String(r.room),at:Number(r.at),away:Boolean(r.away)})).filter(r=>!room || r.room===room);
    const data=store.prepare(`WITH candidates(id) AS (
      SELECT coalesce(values_json->>'bookingId',id) FROM pc_record WHERE menu_code='10-7' AND record_date=?
      UNION
      SELECT coalesce(values_json->>'bookingId',id) FROM pc_record WHERE menu_code='10-7' AND record_date<=?
        AND values_json->>'status' IN ('방문 중','당일 방문','방문 완료')
        GROUP BY coalesce(values_json->>'bookingId',id)
        HAVING max(coalesce(values_json->>'eventDate',record_date))>=? OR sum(values_json->>'status'='방문 완료')=0
    ) SELECT p.id,p.record_date,p.resident_id,r.name,p.values_json FROM candidates c
      JOIN pc_record p ON p.menu_code='10-7' AND coalesce(p.values_json->>'bookingId',p.id)=c.id
      JOIN resident r ON r.id=p.resident_id ORDER BY p.id`).all(date,date,date);
    type Visit={bookingId:number;residentId:number;name:string;room:string|null;status:string;place:string;slot:string;visitors:number;bookingDate:string;
      walkIn:boolean;checkedInAt:number|null;checkedOutAt:number|null};
    const visits=new Map<number,Visit>();
    const lookupRoom=store.prepare(`SELECT room_name FROM room_assignment ra JOIN admission a ON ra.admission_id=a.id
      WHERE a.resident_id=? AND a.admitted_at<=? AND (a.discharged_at IS NULL OR a.discharged_at>?) AND ra.effective_at<=?
      ORDER BY a.admitted_at DESC, ra.effective_at DESC LIMIT 1`);
    for(const r of data){
      const v=JSON.parse(String(r.values_json)) as WorkspaceValues;
      const timestamp=instant(String(v.eventDate??r.record_date)+'T'+v.eventTime+':00+09:00','상태 확인 시각');
      if(timestamp>at) continue;
      const bookingId=Number(v.bookingId??r.id);
      const visit=visits.get(bookingId)??{bookingId,residentId:Number(r.resident_id),name:String(r.name),room:null,
        bookingDate:String(r.record_date),walkIn:v.status==='당일 방문',checkedInAt:null,checkedOutAt:null,
        status:'',place:String(v.place),slot:String(v.slot),visitors:Number(v.visitors)};
      visit.slot=String(v.slot);visit.place=String(v.place);visit.visitors=Number(v.visitors);
      visit.bookingDate=String(r.record_date);
      visit.status=v.status==='당일 방문'?'방문 중':String(v.status);
      if(v.status==='방문 중' || v.status==='당일 방문') visit.checkedInAt=timestamp;
      if(v.status==='방문 완료') visit.checkedOutAt=timestamp;
      visits.set(bookingId,visit);
    }
    const entries=[...visits.values()].filter(v=>{
      if(v.bookingDate!==date && (v.checkedInAt===null || (v.checkedOutAt!==null && v.checkedOutAt<start))) return false;
      const ref=v.checkedInAt??at;
      const assignment=lookupRoom.get(v.residentId,ref,ref,ref);
      v.room=assignment?String(assignment.room_name):null;
      return !room || v.room===room;
    });
    const schedule=store.prepare(`SELECT p.id,r.id residentId,r.name,p.values_json->>'kind' kind,
      (SELECT ra.room_name FROM admission a JOIN room_assignment ra ON ra.admission_id=a.id
        WHERE a.resident_id=p.resident_id AND a.admitted_at<=? AND (a.discharged_at IS NULL OR a.discharged_at>?)
        AND ra.effective_at<=? ORDER BY ra.effective_at DESC LIMIT 1) room
      FROM pc_record p JOIN resident r ON r.id=p.resident_id WHERE p.menu_code='admission-schedule'
      AND p.record_date=? AND p.recorded_at<=? AND p.values_json->>'action'='create'
      AND NOT EXISTS(SELECT 1 FROM pc_record c WHERE c.menu_code=p.menu_code AND c.values_json->>'scheduleId'=p.id AND c.recorded_at<=?)
      ORDER BY p.id`).all(at,at,at,date,at,at).map(r=>({id:Number(r.id),residentId:Number(r.residentId),
        name:String(r.name),kind:String(r.kind),room:r.room===null?null:String(r.room)})).filter(r=>!room || r.room===room);
    const counts={
      plannedAdmissions:schedule.filter(r=>r.kind==='admission').length,plannedDischarges:schedule.filter(r=>r.kind==='discharge').length,
      admissions:stays.filter(s=>s.kind==='입소').length,discharges:stays.filter(s=>s.kind==='퇴소').length,
      residents:new Set(stays.filter(s=>s.kind==='재원').map(s=>s.residentId)).size,
      away:stays.filter(s=>s.kind==='재원' && s.away).length,
      bookings:entries.filter(v=>!v.walkIn && v.bookingDate===date && ['예약 확정','방문 중','방문 완료'].includes(v.status)).length,
      visits:entries.filter(v=>v.checkedInAt!==null && v.checkedInAt>=start).length,
      visitors:entries.filter(v=>v.checkedInAt!==null && v.checkedInAt>=start).reduce((n,v)=>n+v.visitors,0),
      visitingNow:entries.filter(v=>v.status==='방문 중').reduce((n,v)=>n+v.visitors,0)
    };
    store.exec('COMMIT');
    return {date,at,room:room??null,counts,stays,schedule,visits:entries};
  } catch(error) {store.exec('ROLLBACK');throw error;}
}
