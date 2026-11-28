import {requirePermission} from '../care/permissions.ts';
import {freezeForm16Day} from './form16.ts';
import {formatFacts,noteFacts} from './notes.ts';
import {createHash} from 'node:crypto';
import {db} from '../db.ts';
import {CareError,day,id,invalid,text} from '../care/input.ts';
import {listMeals} from '../care/meals.ts';
import {effective} from '../care/planning.ts';
import {residents} from '../care/service.ts';

type Fields=Record<string,unknown>;
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
function conflict(message:string):never{throw new CareError(409,'review_conflict',message);}
function revision(f:Fields,latest:number){
  if(typeof f.expectedVersion!=='string'||f.expectedVersion!==String(latest))
    conflict('기록 차수가 변경됐습니다. 다시 조회해 주세요.');
  if(latest>0)text(f.reason,'새 차수의 사유');
}
function bounds(month:string){
  const first=day(month+'-01','검토 월');
  const end=new Date(first+'T00:00:00Z');
  end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
  return {first,last:end.toISOString().slice(0,10)};
}
function getResident(resident:number){
  const r=db().prepare('SELECT id,name,birth_date FROM resident WHERE id=?').get(resident);
  if(!r)throw new CareError(404,'resident_not_found','수급자를 찾을 수 없습니다.');
  return r;
}
function inputs(resident:number,date:string){
  const store=db(),start=Date.parse(date+'T00:00:00+09:00')/1000,end=start+86400;
  const stays=store.prepare('SELECT * FROM admission WHERE resident_id=? AND admitted_at<? AND (discharged_at IS NULL OR discharged_at>?) ORDER BY admitted_at,id').all(resident,end,start);
  const plans=stays.map(s=>({admissionId:s.id,plan:effective(Number(s.id),date).plan}));
  const meals=stays.flatMap(s=>listMeals(Number(s.id),date).meals);
  const events=store.prepare(`SELECT id,menu_code,values_json,recorder,recorded_at FROM pc_record
    WHERE resident_id=? AND record_date=? AND coalesce(values_json->>'cancelled',0)=0 AND menu_code IN ('2-1','2-2','2-3','2-4','2-5') ORDER BY id`).all(resident,date)
    .map(({values_json,...r})=>({...r,id:Number(r.id),menu_code:String(r.menu_code),recorder:String(r.recorder),values:JSON.parse(String(values_json))}));
  const moves=store.prepare(`SELECT admission_id,effective_at,room_name FROM room_assignment JOIN admission ON admission.id=admission_id
    WHERE resident_id=? AND effective_at>=? AND effective_at<? ORDER BY effective_at`).all(resident,start,end);
  const state=stays.map(s=>residents(Math.min(end-1,s.discharged_at===null?end-1:Number(s.discharged_at)-1),resident).residents[0]);
  return {date,stays,plans,meals,events,state,moves,form16:freezeForm16Day(resident,date)};
}
function reviewIssues(source:ReturnType<typeof inputs>){
  const issues:string[]=[];
  const distinct=new Set<string>();
  for(const event of source.events){
    const v=event.values;
    const key=JSON.stringify([event.menu_code,v.time??v.actualTime,v.service??v.kind,v.outcome??v.status]);
    if(distinct.has(key))issues.push('원기록 #'+event.id+' · 같은 시각·업무의 다른 사건 확인 필요');
    distinct.add(key);
  }
  for(const meal of source.meals){
    if(meal.status==='provided' && (meal.actualDiet!==meal.plannedDiet || meal.actualHelp!==meal.plannedHelp))
      issues.push('식사 #'+meal.id+' · 계획과 실제 식사 형태 또는 도움 차이');
    if(meal.status==='provided' && !meal.performer)issues.push('식사 #'+meal.id+' · 실제 수행자 미확인');
  }
  for(const {plan} of source.plans){
    for(const item of plan?.items??[]){
      if(item.frequency==='매일' && /^(meal\.)?(breakfast|lunch|dinner|snack)$/.test(String(item.service_code)) &&
        !source.meals.some(meal=>meal.planItemId===item.id))
        issues.push('계획 항목 #'+item.id+' · 매일 예정된 끼니의 제공 상태 미입력');
    }
  }
  return issues;
}
export function reviewDay(resident:number,date:string){
  day(date,'업무 일자');getResident(resident);
  const source=inputs(resident,date);
  const previous=db().prepare('SELECT id,version,source_hash,note,signer,reason FROM care_day_review WHERE resident_id=? AND day=? ORDER BY version DESC LIMIT 1').get(resident,date);
  const fingerprint=hash(JSON.stringify(source));
  return {source,issues:reviewIssues(source),fingerprint,previous:previous??null,changed:!!previous&&previous.source_hash!==fingerprint,
    suggestedNote:formatFacts(noteFacts(source),'lines')};
}
export function confirmDay(f:Fields,actor:string){
  const resident=id(String(f.residentId)), date=day(f.date,'업무 일자'),review=reviewDay(resident,date);
  revision(f,Number(review.previous?.version??0));
  if(f.fingerprint!==review.fingerprint)conflict('원기록이 변경됐습니다. 다시 검토해 주세요.');
  if(!review.source.stays.length)conflict('입소 기간에 해당하는 날짜를 확인해 주세요.');
  const actual=review.source.events.some(e=>e.values.status!=='예정')||review.source.meals.length>0;
  if(!actual){
    requirePermission(actor,'month_review.write');
    text(f.exceptionReason,'원기록 미작성 예외 승인 사유');
  }
  if(date>new Date(Date.now()+9*3600000).toISOString().slice(0,10))conflict('미래 일자의 기록을 확인할 수 없습니다.');
  const layout=f.layout??'lines';
  if(layout!=='lines'&&layout!=='grouped'&&layout!=='paragraph')invalid('초안 배치');
  if(f.confirmed!==true)invalid('작성자 확인');
  const note=typeof f.note==='string'?f.note.trim():'';
  const version=Number(review.previous?.version??0)+1;
  const result=db().prepare('INSERT INTO care_day_review(resident_id,day,version,source_hash,source_json,draft,note,signer,reason) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(resident,date,version,review.fingerprint,JSON.stringify(review.source),review.suggestedNote,note,actor,version>1?String(f.reason):null);
  db().prepare('INSERT INTO care_review_note VALUES (?,?,?)').run(result.lastInsertRowid,layout,formatFacts(noteFacts(review.source),layout));
  if(!actual)db().prepare('INSERT INTO care_review_exception VALUES (?,?,?)').run(result.lastInsertRowid,actor,String(f.exceptionReason));
  return {dayReviewId:Number(result.lastInsertRowid),version};
}
export function reviewMonth(resident:number,month:string){
  const person=getResident(resident),{first,last}=bounds(month),days=[];
  for(let cursor=Date.parse(first);cursor<=Date.parse(last);cursor+=86400000){
    const date=new Date(cursor).toISOString().slice(0,10),d=reviewDay(resident,date);
    if(!d.source.stays.length)continue;
    days.push({date,issues:d.issues,recordCount:d.source.events.length+d.source.meals.length,dayReviewId:d.previous?.id??null,
      version:d.previous?.version??0,status:d.changed?'재검토':d.previous?'확인':'미확인',fingerprint:d.fingerprint});
  }
  const versions=db().prepare('SELECT id,version,reviewer,created_at FROM care_month_report WHERE resident_id=? AND month=? ORDER BY version DESC').all(resident,month);
  return {person,month,days,versions,fingerprint:hash(JSON.stringify(days))};
}
export function closeMonth(f:Fields,actor:string){
  const resident=id(String(f.residentId)),month=text(f.month,'검토 월'),review=reviewMonth(resident,month);
  const latest=Number(review.versions[0]?.version??0);revision(f,latest);
  if(f.fingerprint!==review.fingerprint)conflict('월간 검토 결과가 변경됐습니다.');
  if(!review.days.length||review.days.some(d=>d.status!=='확인'))conflict('입소 기간 중 미확인 또는 변경된 하루 기록을 먼저 검토해 주세요.');
  const days=review.days.map(d=>{
    const stored=db().prepare('SELECT source_json,note,signer,version FROM care_day_review WHERE id=?').get(d.dayReviewId)!;
    const exception=db().prepare('SELECT approver,reason FROM care_review_exception WHERE review_id=?').get(d.dayReviewId);
    return {exception:exception??null,date:d.date,dayReviewId:d.dayReviewId,version:stored.version,source:JSON.parse(String(stored.source_json)),note:stored.note,signer:stored.signer};
  });
  const institution=db().prepare("SELECT values_json FROM pc_record WHERE menu_code='9-1' AND record_date<=? ORDER BY record_date DESC,id DESC LIMIT 1")
    .get(bounds(month).last);
  const facility=institution?JSON.parse(String(institution.values_json)):null;
  const snapshot={resident:review.person,institution:facility?{name:facility.name,institutionId:facility.institutionId}:null,
    form16Version:'2019-09-27-map-v1',month,formVersion:'facility-care-summary-v1',days};
  const result=db().prepare('INSERT INTO care_month_report(resident_id,month,version,snapshot,reviewer,reason) VALUES (?,?,?,?,?,?)')
    .run(resident,month,latest+1,JSON.stringify(snapshot),actor,latest?String(f.reason):null);
  return {reportId:Number(result.lastInsertRowid),version:latest+1};
}
export function archivedReport(reportId:number){
  const store=db(),r=store.prepare('SELECT * FROM care_month_report WHERE id=?').get(reportId);
  if(!r)throw new CareError(404,'report_not_found','확정된 출력본을 찾을 수 없습니다.');
  return {...r,version:Number(r.version),snapshot:JSON.parse(String(r.snapshot)),deliveries:store.prepare('SELECT * FROM report_delivery WHERE report_id=? ORDER BY id').all(reportId)};
}
export function acknowledgeDelivery(f:Fields,actor:string){
  const reportId=id(String(f.reportId));archivedReport(reportId);
  const recipient=text(f.recipient,'수령인'),evidence=text(f.evidence,'직접 수령 증빙'),date=day(f.date,'수령일');
  const existing=db().prepare('SELECT 1 FROM report_delivery WHERE report_id=? AND recipient=?').get(reportId,recipient);
  const reason=existing?text(f.reason,'재교부 사유'):null;
  const inserted=db().prepare('INSERT INTO report_delivery(report_id,recipient,day,evidence,reason,actor) VALUES (?,?,?,?,?,?)')
    .run(reportId,recipient,date,evidence,reason,actor);
  return {deliveryId:Number(inserted.lastInsertRowid),reportId};
}
