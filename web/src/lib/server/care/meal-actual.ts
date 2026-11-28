import {db} from '../db.ts';
import {CareError,invalid,text} from './input.ts';
import {requirePermission} from './permissions.ts';
type Fields=Record<string,unknown>;
const optional=(v:unknown,key:string)=>v==null?null:text(v,key);
const intakeValues=['none','refused','less_than_half','half','half_or_more','full','unknown'];

export function mealWriteAccess(operation:string|null,f:Fields,actor:string){
  if(!['meal.record','meal.recordBatch','meal.correct'].includes(operation??''))return;
  if(operation==='meal.correct')requirePermission(actor,'meal.write');
  const entries=operation==='meal.recordBatch'?f.entries:operation==='meal.correct'?[f.actual]:[f];
  if(!Array.isArray(entries))invalid('식사 기록');
  for(const entry of entries){
    if(!entry||Array.isArray(entry)||typeof entry!=='object')invalid('식사 기록');
    const row=entry as Fields;
    if(row.performer!=null&&row.performer!==actor)requirePermission(actor,'care.proxy');
  }
}

export function mealActual(f:Fields,actor:string,correction=false,originalRecorder=actor){
  const status=text(f.status,'status');
  if(!['provided','not_provided','not_applicable'].includes(status))invalid('status');
  const provided=status==='provided';
  if(!provided && [f.actualDiet,f.actualHelp,f.intake,f.performer,f.proxyReason].some(v=>v!=null))
    invalid('미제공 항목의 실제 제공값·수행자');
  const performer=provided?(f.performer==null&&!correction?actor:text(f.performer,'실제 수행 직원')):null;
  const proxy=performer!==null && performer!==originalRecorder;
  if(proxy && !db().prepare('SELECT 1 FROM staff WHERE google_sub=?').get(performer))invalid('시설에 등록된 수행 직원');
  if(!proxy && f.proxyReason!=null)invalid('대리입력 사유');
  const actualDiet=provided?text(f.actualDiet,'actualDiet'):null,actualHelp=provided?text(f.actualHelp,'actualHelp'):null;
  const intake=provided?text(f.intake,'intake'):null;
  if(intake&&!intakeValues.includes(intake))invalid('intake');
  return {status,actualDiet,actualHelp,intake,reason:provided?optional(f.reason,'reason'):text(f.reason,'reason'),
    observation:optional(f.observation,'observation'),actionTaken:optional(f.actionTaken,'actionTaken'),performer,
    proxyReason:proxy?text(f.proxyReason,'대리 입력 사유'):null};
}

function current(mealId:number){
  const row=db().prepare(`SELECT id,revision,status,actual_diet AS actualDiet,actual_help AS actualHelp,intake,reason,
    observation,action_taken AS actionTaken,performer,proxy_reason AS proxyReason,recorder,occurred_at AS occurredAt,
    item_id AS planItemId FROM effective_meal_record WHERE id=?`).get(mealId);
  if(!row)throw new CareError(404,'meal_not_found','식사 원기록을 찾을 수 없습니다.');
  return row;
}
export function mealCorrections(mealId:number){
  const latest=current(mealId);
  const history=db().prepare(`SELECT revision,previous_json,actual_json,reason,corrected_by AS correctedBy,
    corrected_at AS correctedAt FROM meal_correction WHERE meal_id=? ORDER BY revision`).all(mealId).map(
      ({previous_json,actual_json,...row})=>({...row,previous:JSON.parse(String(previous_json)),actual:JSON.parse(String(actual_json))}));
  return {mealId,latest,history};
}
export function correctMeal(mealId:number,f:Fields,actor:string){
  const row=current(mealId);
  if(!Number.isSafeInteger(f.expectedRevision)||f.expectedRevision!==row.revision)
    throw new CareError(409,'meal_revision_conflict','최신 식사 기록 차수를 다시 확인해 주세요.');
  const reason=text(f.reason,'정정 사유');
  if(!f.actual||Array.isArray(f.actual)||typeof f.actual!=='object')invalid('정정할 실제값');
  const input=f.actual as Fields;
  const allowed=['status','actualDiet','actualHelp','intake','reason','observation','actionTaken','performer','proxyReason'];
  if(Object.keys(input).some(k=>!allowed.includes(k)))invalid('변경할 수 없는 식사 기록 항목');
  const updated={...input};
  if(input.performer===row.performer && input.proxyReason==null && row.proxyReason)updated.proxyReason=row.proxyReason;
  const actual=mealActual(updated,actor,true,String(row.recorder));
  const previous=Object.fromEntries(Object.keys(actual).map(k=>[k,row[k]]));
  if(JSON.stringify(actual)===JSON.stringify(previous))invalid('변경된 실제값');
  const revision=Number(row.revision)+1;
  db().prepare(`INSERT INTO meal_correction(meal_id,revision,previous_json,actual_json,reason,corrected_by)
    VALUES(?,?,?,?,?,?)`).run(mealId,revision,JSON.stringify(previous),JSON.stringify(actual),reason,actor);
  return {mealId,revision,actual};
}
