import {command} from '#lib/server/care/http.ts';
import {CareError,day,invalid,text} from '#lib/server/care/input.ts';
import {db} from '#lib/server/db.ts';

export const POST=command((_event, fields, actor)=>{
  const resident=fields.residentId,kind=fields.kind,action=fields.action;
  if(typeof resident!=='number' || !Number.isSafeInteger(resident) || resident<1) invalid('수급자 번호');
  if(kind!=='admission' && kind!=='discharge') invalid('예정 구분');
  if(action!=='create' && action!=='cancel') invalid('처리 구분');
  const scheduledOn=day(fields.scheduledOn,'예정일');
  const store=db();
  if(!store.prepare('SELECT 1 FROM resident WHERE id=?').get(resident))
    throw new CareError(404,'resident_not_found','수급자를 찾을 수 없습니다.');
  const current=store.prepare(`SELECT p.id FROM pc_record p WHERE p.menu_code='admission-schedule'
    AND p.record_date=? AND p.resident_id=? AND p.values_json->>'kind'=? AND p.values_json->>'action'='create'
    AND NOT EXISTS(SELECT 1 FROM pc_record c WHERE c.menu_code=p.menu_code AND c.values_json->>'scheduleId'=p.id)`)
    .get(scheduledOn,resident,kind);
  if(action==='create'){
    if(fields.scheduleId!=null) invalid('신규 예정 건 번호');
    if(current) throw new CareError(409,'duplicate_schedule','같은 수급자의 해당 일자 예정 건이 있습니다.');
  }else{
    if(!Number.isSafeInteger(fields.scheduleId) || !current || current.id!==fields.scheduleId)
      throw new CareError(409,'schedule_changed','취소 가능한 예정 원기록을 확인해 주세요.');
    text(fields.reason,'취소 사유');
  }
  const values={kind,action,scheduleId:fields.scheduleId,reason:fields.reason==null?null:text(fields.reason,'사유')};
  const result=store.prepare(`INSERT INTO pc_record(menu_code,record_date,resident_id,values_json,recorder)
    VALUES ('admission-schedule',?,?,?,?)`).run(scheduledOn,resident,JSON.stringify(values),actor);
  return {scheduleId:action==='create'?Number(result.lastInsertRowid):Number(fields.scheduleId),eventId:Number(result.lastInsertRowid),residentId:resident,scheduledOn,kind,action};
},201,true);
