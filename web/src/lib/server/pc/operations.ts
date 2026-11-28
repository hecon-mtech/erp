import {validateCandidate} from './case-candidates.ts';
import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {WorkspaceRow, WorkspaceValues} from '../../pc/workspace-types.ts';

function check(value:unknown, message:string):asserts value {
  if(!value) throw new Error(message);
}

function validateSchedule(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  const rehab=row.code.startsWith('4-');
  const scheduleCode=rehab?'4-2':'5-2';
  const isSchedule=row.code===scheduleCode;
  const activityKey = rehab?'therapy':'program';
  if(v.scheduleId){
    const source=db.prepare(`SELECT record_date,resident_id,values_json FROM pc_record WHERE menu_code=? AND id=?`).get(scheduleCode,v.scheduleId);
    check(source && String(source.resident_id)===row.subjectId,'같은 수급자의 원래 일정을 선택해 주세요.');
    const schedule:WorkspaceValues=JSON.parse(String(source.values_json));
    check(source.record_date===row.date && schedule.status==='예정' && schedule[activityKey]===v[activityKey],
      '예정된 날짜와 치료·프로그램명이 원기록과 일치해야 합니다.');
    check(!db.prepare(`SELECT 1 FROM pc_record WHERE menu_code=? AND values_json->>'scheduleId'=? AND values_json->>'status'='취소'`)
      .get(scheduleCode,v.scheduleId),'이미 취소한 일정입니다.');
    if(isSchedule) check(!db.prepare(`SELECT 1 FROM pc_record WHERE menu_code=? AND values_json->>'scheduleId'=?`)
      .get(rehab?'4-1':'5-1',v.scheduleId),'실시 기록이 있는 일정은 취소할 수 없습니다.');
    else check(!db.prepare(`SELECT 1 FROM pc_record WHERE menu_code=? AND values_json->>'scheduleId'=?`)
      .get(row.code,v.scheduleId),'이미 이 일정에 실시 여부를 기록했습니다.');
  }
  if(isSchedule && v.status==='예정'){
    const overlap=db.prepare(`SELECT 1 FROM pc_record s WHERE s.menu_code=? AND s.record_date=? AND s.resident_id=?
      AND s.values_json->>'status'='예정' AND s.values_json->>'startTime'<? AND s.values_json->>'endTime'>?
      AND NOT EXISTS (SELECT 1 FROM pc_record c WHERE c.menu_code=s.menu_code AND c.values_json->>'scheduleId'=s.id
      AND c.values_json->>'status'='취소')`).get(scheduleCode,row.date,row.subjectId,v.endTime,v.startTime);
    check(!overlap,'수급자의 같은 시간대에 다른 일정이 있습니다.');
  }
  if(!isSchedule){
    const key=rehab?'therapist':'facilitator';
    const people=db.prepare('SELECT google_sub,email FROM staff WHERE google_sub=? OR email=?').all(v[key],v[key]);
    check(people.length===1,'수행 직원 계정 또는 이메일을 확인해 주세요.');
    v.performerId=String(people[0].google_sub);
    v.performerName=String(people[0].email);
  }
}

function validateGroup(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  const last=db.prepare(`SELECT record_date,values_json FROM pc_record WHERE menu_code='5-3' AND resident_id=? AND values_json->>'groupName'=?
    ORDER BY record_date DESC,id DESC LIMIT 1`).get(row.subjectId,v.groupName);
  check(!last || row.date>=String(last.record_date),'기존 그룹 변경 이후의 적용일을 입력해 주세요.');
  const assigned=last && JSON.parse(String(last.values_json)).assignment==='배정';
  check(v.assignment==='해제'?assigned:!assigned,'현재 배정 상태에서 가능한 변경을 선택해 주세요.');
}

// Hash only version-sensitive source fields used by the daily totals. Do not expose resident identifiers in the log.
function dailySources(db:DatabaseSync,date:string){
  const start=Date.parse(date+'T00:00:00+09:00')/1000;
  const end=start+86400;
  const admission=db.prepare(`SELECT id,admitted_at,CASE WHEN discharged_at<$end THEN discharged_at END AS discharged_at
    FROM admission WHERE admitted_at<$end AND (discharged_at IS NULL OR discharged_at>=$start) ORDER BY id`).all({$start:start,$end:end});
  const outings=db.prepare(`SELECT id,kind,departed_at,CASE WHEN returned_at<$end THEN returned_at END AS returned_at
    FROM outing WHERE departed_at<$end AND (returned_at IS NULL OR returned_at>=$start) ORDER BY id`).all({$end:end,$start:start});
  const codes=['2-3','3-1','5-2','6-1','6-2','6-3','8-1','8-2'];
  const events=db.prepare(`SELECT id,menu_code,values_json FROM pc_record WHERE record_date=? AND
    menu_code IN (SELECT value FROM json_each(?)) ORDER BY id`).all(date,JSON.stringify(codes));
  const census = admission.filter(r=>r.discharged_at===null).length;
  const source=(code:string)=>events.filter(r=>r.menu_code===code).map(r=>({...JSON.parse(String(r.values_json)),recordId:r.id}));
  const meals=source('6-1');
  const visits=source('3-1').filter(r=>['외부 진료','계약의사 진료'].includes(r.kind)&&r.outcome==='제공');
  const schedules=source('5-2');
  const cancelled=new Set(schedules.filter(r=>r.status==='취소').map(r=>r.scheduleId));
  const planned=schedules.filter(r=>r.status==='예정'&&!cancelled.has(r.recordId));
  const staff=source('8-1');
  const shifts=source('8-2').filter(r=>r.shift!=='휴무');
  const baths=source('2-3').filter(r=>r.status==='실시');
  const fingerprint=createHash('sha256').update(JSON.stringify([admission,outings,events])).digest('hex');
  const away=outings.filter(r=>r.returned_at===null).length;
  return {fingerprint,summary:`기관 전체 · 일말 재적 ${census}명 · 미복귀 ${away}건 · 입소 ${admission.filter(r=>Number(r.admitted_at)>=start).length}건 · 퇴소 ${admission.filter(r=>r.discharged_at!==null).length}건 · 근무 예정 ${shifts.length}건 · 입사 ${staff.filter(r=>r.employment==='입사').length}건 · 퇴사 ${staff.filter(r=>r.employment==='퇴사').length}건 · 점검 원기록 ${source('6-2').length+source('6-3').length}건 · 프로그램 예정 ${planned.length}건 · 목욕 실시 ${baths.length}건 · 진료 실시 ${visits.length}건 · 식단 ${meals.map(m=>m.meal+' '+m.menu).join(', ')||'미입력'}`};
}

function saveLog(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  const last=db.prepare(`SELECT id,values_json FROM pc_record WHERE menu_code='6-4' AND record_date=? AND values_json->>'unit'=?
    ORDER BY id DESC LIMIT 1`).get(row.date,v.unit);
  const previous:WorkspaceValues=last?JSON.parse(String(last.values_json)):{};
  check(last?last.id===v.previousId:!v.previousId,'운영일지 차수가 바뀌었습니다. 최신 일지 번호를 확인해 주세요.');
  const allowed:Record<string,string[]>={'':['초안','대상 제외'],'초안':['초안','검토 대기','대상 제외'],'검토 대기':['확정','보완 필요'],
    '보완 필요':['초안','검토 대기'],'확정':['초안'],'대상 제외':['초안']};
  check(allowed[String(previous.status??'')]?.includes(String(v.status)),'현재 일지 상태에서 가능한 변경을 선택해 주세요.');
  if(v.status==='확정') check(row.date<=new Date(Date.now()+9*3600_000).toISOString().slice(0,10),'미래 일지는 확정할 수 없습니다.');
  const sources=dailySources(db,row.date);
  if(v.status==='확정') check(previous.sourceVersion===sources.fingerprint,'제출 후 원기록이 바뀌었습니다. 보완 후 다시 검토해 주세요.');
  v.revision=Number(previous.revision??0)+1;
  v.sourceVersion=sources.fingerprint;
  v.dailySummary=sources.summary;
}

function validateCase(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  const records=db.prepare(`SELECT record_date,values_json FROM pc_record WHERE menu_code='8-5' AND resident_id=?
    AND values_json->>'caseKey'=? ORDER BY record_date,id`).all(row.subjectId,v.caseKey);
  const history:WorkspaceValues[]=records.map(r=>JSON.parse(String(r.values_json)));
  const last=String(history.at(-1)?.stage??'');
  check(!records.length || row.date>=String(records.at(-1)!.record_date),'이전 사례 단계 이후의 일자를 입력해 주세요.');
  const next:Record<string,string[]>={
    '':['후보 검토','선정'],'후보 검토':['선정','보류','제외'],'선정':['회의','보류'],'보류':['후보 검토','선정','제외'],
    '회의':['회의','조치 반영','재검토'],'조치 반영':['조치 반영','후속 평가','재검토'],'후속 평가':['조치 반영','후속 평가','종결','재검토'],
    '재검토':['후보 검토','선정','회의','보류','제외'],'제외':['재검토'],'종결':['재검토']
  };
  check(next[last]?.includes(String(v.stage)),'사례 진행 이력에 맞는 단계를 선택해 주세요.');
  if(v.stage==='조치 반영') check(!history.some(p=>p.stage==='조치 반영' && p.actionKey===v.actionKey),'이미 반영한 조치입니다.');
  if(v.stage==='후속 평가') {
    const actionIndex=history.findIndex(p=>p.stage==='조치 반영' && p.actionKey===v.actionKey);
    check(actionIndex!==-1,'실제로 반영한 조치의 식별명을 선택해 주세요.');
    check(v.reviewDate>=String(records[actionIndex].record_date) && v.reviewDate<=row.date,'후속 평가일은 실제 반영일부터 기록일까지여야 합니다.');
  }
  if(v.stage==='종결')check(history.filter(p=>p.stage==='조치 반영').every(a=>history.some(p=>p.stage==='후속 평가' && p.actionKey===a.actionKey)),
    '후속 평가가 남아 있는 조치가 있습니다.');
}
function validateLeave(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  const days=(Date.parse(String(v.until))-Date.parse(row.date))/86400000+1;
  check(Number(v.days)<=days,'사용 일수가 신청 기간보다 깁니다.');
  if(v.status==='신청')return;
  const original=db.prepare(`SELECT * FROM pc_record WHERE id=? AND menu_code='8-13' AND staff_id=?`).get(v.requestEntry,row.subjectId);
  const initial=original && JSON.parse(String(original.values_json));
  check(initial?.status==='신청' && original!.record_date===row.date && initial.category===v.category && initial.until===v.until && initial.days===v.days,
    '같은 직원·휴가 종류·기간의 원래 신청을 선택해 주세요.');
  const last=db.prepare(`SELECT values_json->>'status' AS status FROM pc_record WHERE menu_code='8-13' AND values_json->>'requestEntry'=? ORDER BY id DESC LIMIT 1`).get(v.requestEntry);
  check(!last || (last.status==='승인' && v.status==='취소'),'이 신청은 이미 처리되었습니다.');
}

export function beforeOperationsWrite(row:WorkspaceRow,db:DatabaseSync):void {
  const {code,values:v}=row;
  if(!/^(4|5|6|8)-/.test(code))return;
  if(v.until)check(v.until>=row.date,'종료일은 시작일보다 빠를 수 없습니다.');
  if(['4-1','4-2','5-1','5-2'].includes(code)) validateSchedule(row,db);
  if(code==='5-3')validateGroup(row,db);
  if(code==='6-4')saveLog(row,db);
  if(code==='8-5'){validateCandidate(row,db);validateCase(row,db);}
  if(code==='8-13')validateLeave(row,db);
  if(code==='8-2' && v.shift!=='휴무'){
    check(String(v.endDate)+'T'+v.endTime>row.date+'T'+v.startTime,'근무 종료는 시작 이후여야 합니다. 야간 근무는 종료일을 확인해 주세요.');
    const clash=db.prepare(`SELECT 1 FROM pc_record WHERE menu_code='8-2' AND staff_id=? AND values_json->>'shift'!='휴무'
      AND record_date||'T'||(values_json->>'startTime')<? AND (values_json->>'endDate')||'T'||(values_json->>'endTime')>?`)
      .get(row.subjectId,String(v.endDate)+'T'+v.endTime,row.date+'T'+v.startTime);
    check(!clash,'기존 근무표와 시간이 겹칩니다.');
  }
}

export function annotateOperationsRead(code:string,rows:WorkspaceRow[],db:DatabaseSync):WorkspaceRow[]{
  if(code==='8-12'){
    const lookup=db.prepare('SELECT email FROM staff WHERE google_sub=?');
    const names=new Map<string,string>();
    return rows.map(row=>{
      const staff=String(row.subjectId);
      if(!names.has(staff))names.set(staff,String(lookup.get(staff)?.email??staff));
      return {...row,subjectName:names.get(staff)!};
    });
  }
  if(code!=='6-4')return rows;
  const daily=new Map<string,ReturnType<typeof dailySources>>();
  return rows.map(row=>{
    if(!daily.has(row.date))daily.set(row.date,dailySources(db,row.date));
    const snapshot=daily.get(row.date)!;
    const {sourceVersion,...values}=row.values;
    const reviewState=row.values.status==='확정' && sourceVersion!==snapshot.fingerprint?'재검토 필요':String(row.values.status);
    return {...row,values:{...values,reviewState}};
  });
}
