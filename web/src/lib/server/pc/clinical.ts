import { db } from '../db.ts';
import type { WorkspaceRow, WorkspaceValues } from '../../pc/workspace-types.ts';

export function clinicalLegacyRows(code:string,from:string,to:string):WorkspaceRow[] {
  if(code!=='2-1-1')return [];
  const records=db().prepare(`
    SELECT m.id, date(m.occurred_at,'unixepoch','+9 hours') AS date, r.id AS residentId, r.name,
           time(m.occurred_at,'unixepoch','+9 hours') AS time, m.status, m.actual_diet, m.actual_help,
           m.observation, m.action_taken, m.reason, m.performer, s.email
    FROM effective_meal_record m JOIN care_plan_item i ON i.id=m.item_id JOIN care_plan_version p ON p.id=i.plan_id
    JOIN admission a ON a.id=p.admission_id JOIN resident r ON r.id=a.resident_id
    JOIN staff s ON s.google_sub=m.recorder
    WHERE m.occurred_at>=unixepoch(? || 'T00:00:00+09:00')
      AND m.occurred_at<unixepoch(? || 'T00:00:00+09:00')+86400
    ORDER BY m.occurred_at,m.id
  `).all(from,to);
  return records.map(r=>{
    const values:WorkspaceValues={service:'식사',time:String(r.time),outcome:
      r.status==='provided'?'제공':r.status==='not_provided'?'미제공':'대상 아님'};
    for(const [key,column] of Object.entries({actualDiet:'actual_diet',actualHelp:'actual_help',observation:'observation',action:'action_taken',reason:'reason',performer:'performer'})){
      if(r[column]!=null)values[key]=String(r[column]);
    }
    return {id:Number(r.id),code,date:String(r.date),subjectId:String(r.residentId),subjectName:String(r.name),values,recorder:String(r.email)};
  });
}

export function beforeClinicalWrite(row:WorkspaceRow,store:ReturnType<typeof db>){
  const v=row.values;
  if(row.code==='1-1-1'){
    if(v.stage==='접수'){
      if(v.applicationId)throw Error('신규 접수에는 이전 접수 번호를 입력할 수 없습니다.');
    }else{
      if(!Number.isSafeInteger(v.applicationId))throw Error('최초 접수 번호를 입력해 주세요.');
      const app=store.prepare("SELECT record_date FROM pc_record WHERE id=? AND menu_code='1-1-1' AND resident_id=? AND values_json->>'stage'='접수'").get(v.applicationId,row.subjectId);
      if(!app)throw Error('수급자의 대기 접수 기록을 확인해 주세요.');
      const latest=store.prepare("SELECT record_date,values_json->>'stage' AS stage FROM pc_record WHERE menu_code='1-1-1' AND values_json->>'applicationId'=? ORDER BY id DESC LIMIT 1").get(v.applicationId);
      const previous=String(latest?.stage??'접수');
      const transitions:Record<string,string[]>={'접수':['상담','입소 예정','철회'],'상담':['상담','입소 예정','철회'],'입소 예정':['입소 완료','철회']};
      if(!transitions[previous]?.includes(String(v.stage))||row.date<String(latest?.record_date??app.record_date))throw Error('신청 일자와 직전 진행 상태를 확인해 주세요.');
      if(v.stage==='입소 완료'&&!store.prepare(`SELECT 1 FROM admission WHERE resident_id=?
        AND date(admitted_at,'unixepoch','+9 hours') BETWEEN ? AND ?`).get(row.subjectId,app.record_date,row.date))throw Error('이 대기 접수 이후 실제 입소 건이 없습니다.');
    }
    return;
  }
  if(!/^[23]-/.test(row.code))return;
  let time:string|number|undefined=v.actualTime??v.time??v.start;
  if(row.code==='2-3'&&v.status==='예정')time=undefined;
  const start=Date.parse(row.date+'T00:00:00+09:00')/1000;
  const at=time?Date.parse(row.date+'T'+time+':00+09:00')/1000:null;
  const stay=store.prepare(`SELECT id,discharged_at FROM admission WHERE resident_id=? AND admitted_at<?
    AND (discharged_at IS NULL OR discharged_at>?)`).get(row.subjectId,at===null?start+86400:at+1,at??start);
  if(!stay)throw Error('입소 기간에 해당하는 수급자와 기록 일시를 선택해 주세요.');
  if(row.code==='2-4' && v.endDate){
    const end=Date.parse(v.endDate+'T'+v.end+':00+09:00')/1000;
    if(end<Number(at)||(stay.discharged_at!==null&&end>Number(stay.discharged_at)))throw Error('해제 시각은 시작 이후 입소 기간 안으로 입력해 주세요.');
  }
  if(row.code==='2-3'){
    if(v.status==='예정'&&v.scheduleId)throw Error('새 예정 기록에는 원일정 번호를 입력하지 않습니다.');
    if(v.scheduleId){
      const source=store.prepare("SELECT values_json FROM pc_record WHERE id=? AND resident_id=? AND menu_code='2-3' AND values_json->>'status'='예정'").get(v.scheduleId,row.subjectId);
      if(!source)throw Error('수급자의 원 목욕 일정을 확인해 주세요.');
      const schedule=JSON.parse(String(source.values_json));
      if(schedule.scheduledDate!==v.scheduledDate||schedule.time!==v.time||schedule.method!==v.method)throw Error('원래 목욕 일정과 날짜·시각·방법이 다릅니다.');
      if(store.prepare("SELECT 1 FROM pc_record WHERE menu_code='2-3' AND values_json->>'scheduleId'=?").get(v.scheduleId))throw Error('이미 처리한 목욕 일정입니다.');
    }
  }
  row.values.admissionId=Number(stay.id);
}
