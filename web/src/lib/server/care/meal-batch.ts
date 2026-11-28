import {db} from '../db.ts';
import {CareError,day,instant,invalid} from './input.ts';
import {effective} from './planning.ts';
import {listMeals,recordMeal} from './meals.ts';

const servings=['breakfast','lunch','dinner','snack'];
function meal(value:unknown):string{
  if(typeof value!=='string'||!servings.includes(value))invalid('끼니');
  return value;
}
function numberId(value:unknown,field:string):number{
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<=0)invalid(field);
  return value;
}
export function batchOptions(dateValue:unknown,servingValue:unknown){
  const date=day(dateValue,'조회일'),serving=meal(servingValue);
  const start=Date.parse(date+'T00:00:00+09:00')/1000;
  const stays=db().prepare(`SELECT a.id,r.id AS residentId,r.name,r.birth_date FROM admission a JOIN resident r ON r.id=a.resident_id
    WHERE a.admitted_at<? AND (a.discharged_at IS NULL OR a.discharged_at>?) ORDER BY r.name,r.birth_date,r.id,a.id`).all(start+86400,start);
  const options=stays.flatMap(s=>{
    const admissionId=Number(s.id);
    const items=effective(admissionId,date).plan?.items??[];
    const records=listMeals(admissionId,date).meals;
    return items.filter(i=>i.service_code===serving||i.service_code==='meal.'+serving).map(i=>{
      const planItemId=Number(i.id);
      return {residentId:Number(s.residentId),name:String(s.name),birthDate:String(s.birth_date),admissionId,planItemId,
        scheduledTime:String(i.scheduled_time),plannedDiet:i.planned_diet===null?'':String(i.planned_diet),
        plannedHelp:String(i.assistance_level),records:records.filter(r=>r.planItemId===planItemId)};
    });
  });
  return {date,meal:serving,options};
}
export function recordBatch(fields:Record<string,unknown>,actor:string){
  const date=day(fields.date,'기록일'),serving=meal(fields.meal);
  if(!Array.isArray(fields.entries)||!fields.entries.length||fields.entries.length>200)invalid('선택한 식사 기록(1~200건)');
  const seen=new Set<string>();
  const items=fields.entries.map((value,index)=>{
    try{
      if(!value||Array.isArray(value)||typeof value!=='object')invalid('선택한 행');
      const entry=value as Record<string,unknown>;
      const allowed=['admissionId','planItemId','occurredAt','status','actualDiet','actualHelp','intake','reason','observation','actionTaken','performer','proxyReason'];
      if(Object.keys(entry).some(key=>!allowed.includes(key)))invalid('등록되지 않은 항목');
      const admissionId=numberId(entry.admissionId,'입소 번호'),planItemId=numberId(entry.planItemId,'계획 항목 번호');
      const at=instant(entry.occurredAt,'실제 제공 시각');
      if(new Date((at+9*3600)*1000).toISOString().slice(0,10)!==date)invalid('선택한 날짜의 실제 제공 시각');
      const key=[admissionId,planItemId,at].join('/');
      if(seen.has(key))invalid('같은 시각에 중복 선택된 계획 항목');
      seen.add(key);
      return recordMeal(admissionId,{...entry,meal:serving},actor);
    }catch(e){
      if(e instanceof CareError)throw new CareError(e.status,e.code,(index+1)+'번째 식사 기록 · '+e.message);
      throw e;
    }
  });
  return {date,meal:serving,items};
}
