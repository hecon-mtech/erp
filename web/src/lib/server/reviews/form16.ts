import {db} from '../db.ts';

export function freezeForm16Day(resident:number,date:string){
  const store=db();
  const start=Date.parse(date+'T00:00:00+09:00')/1000,end=start+86400;
  const stays=store.prepare(`SELECT id,admitted_at,discharged_at FROM admission WHERE resident_id=? AND admitted_at<?
    AND (discharged_at IS NULL OR discharged_at>?) ORDER BY admitted_at,id`).all(resident,end,start);
  const institution=store.prepare(`SELECT values_json->>'name' AS name,values_json->>'institutionId' AS code FROM pc_record
    WHERE menu_code='9-1' AND record_date<=? ORDER BY record_date DESC,id DESC LIMIT 1`).get(date);
  const recognition=store.prepare(`SELECT a.metadata->>'recognitionNumber' AS number FROM admission_file a
    JOIN admission_file_event e ON e.file_id=a.id AND e.revision=1
    WHERE a.resident_id=? AND a.kind='eligibility' AND a.metadata->>'document'='장기요양인정서'
      AND a.metadata->>'from'<=? AND a.metadata->>'until'>=? AND e.occurred_on<=?
      AND NOT EXISTS(SELECT 1 FROM admission_file n JOIN admission_file_event ne ON ne.file_id=n.id AND ne.revision=1
         WHERE n.predecessor_id=a.id AND ne.occurred_on<=?) ORDER BY e.occurred_on DESC,a.id DESC LIMIT 1`).get(resident,date,date,date,date);
  const grade=store.prepare('SELECT grade FROM recognition WHERE resident_id=? AND effective_on<=? AND valid_until>=? ORDER BY effective_on DESC LIMIT 1')
    .get(resident,date,date);
  const segments=[];
  for(const stay of stays){
    const from=Math.max(start,Number(stay.admitted_at)),to=Math.min(end,stay.discharged_at===null?end:Number(stay.discharged_at));
    if(from>=to)continue;
    const times=store.prepare('SELECT effective_at FROM room_assignment WHERE admission_id=? AND effective_at>? AND effective_at<? ORDER BY effective_at')
      .all(stay.id,from,to).map(r=>Number(r.effective_at));
    const points=[from,...times,to];
    for(let i=0;i<points.length-1;i++){
      const room=store.prepare('SELECT room_name FROM room_assignment WHERE admission_id=? AND effective_at<=? ORDER BY effective_at DESC LIMIT 1')
        .get(stay.id,points[i]);
      segments.push({from:points[i],to:points[i+1],admissionId:Number(stay.id),grade:String(grade?.grade??''),room:String(room?.room_name??''),
        recognitionNumber:String(recognition?.number??''),institutionName:String(institution?.name??''),institutionCode:String(institution?.code??'')});
    }
  }
  const outings=store.prepare(`SELECT o.id,o.departed_at,o.returned_at,o.kind FROM outing o JOIN admission a ON a.id=o.admission_id
    WHERE a.resident_id=? AND ((o.departed_at>=? AND o.departed_at<?) OR (o.returned_at>=? AND o.returned_at<?)) ORDER BY o.departed_at,o.id`)
    .all(resident,start,end,start,end);
  return {segments,outings};
}
