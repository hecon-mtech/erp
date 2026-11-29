import { db } from '../db.ts';
import { day, instant, invalid, text } from './input.ts';
import { effective } from './planning.ts';
import { similarResidents } from './resident-name.ts';
import { listMeals } from './meals.ts';

const mealNames=['breakfast','lunch','dinner','snack'];
type Person = {name?: string; residentId?: number};
type Dates = {mode:'dates';values:string[]}|{mode:'range';from:string;to:string}|{mode:'recorded'}|{mode:'until';to:string};
export type Group = {all?:boolean;residents:Person[];meals:string[];dates:Dates};
type View = 'actual'|'plan'|'compare';

function object(value:unknown):Record<string,unknown>{
  if(!value || typeof value!=='object' || Array.isArray(value))invalid('조건');
  return value as Record<string,unknown>;
}
function array(value:unknown,field:string,max:number):unknown[]{
  if(!Array.isArray(value)||!value.length||value.length>max)invalid(field);
  return value;
}
function meal(value:unknown){
  if(typeof value!=='string'||!mealNames.includes(value))invalid('meal');
  return value;
}
function dates(value:unknown):Dates{
  const d=object(value);
  if(d.mode==='recorded')return {mode:'recorded'};
  if(d.mode==='until'){const to=text(d.to,'종료일');cutoff(to);return {mode:'until',to};}
  if(d.mode==='dates')return {mode:'dates',values:[...new Set(array(d.values,'dates',366).map(v=>day(v,'date')))]};
  if(d.mode!=='range')invalid('dates.mode');
  const from=day(d.from,'from'),to=day(d.to,'to');
  if(from>to || Date.parse(to)-Date.parse(from)>3660*86400000)invalid('조회 기간');
  return {mode:'range',from,to};
}
// Calendar bounds include the full facility day. Instant bounds include the exact second.
function cutoff(to:string){
  if(to.length===10)return instant(day(to,'종료일')+'T23:59:59+09:00','종료 시각');
  return instant(to,'종료 시각');
}
function person(value:unknown):Person{
  const p=object(value);
  const name=p.name==null?undefined:text(p.name,'name');
  const residentId=p.residentId;
  if(residentId!=null && (typeof residentId!=='number'||!Number.isSafeInteger(residentId)||residentId<1))invalid('residentId');
  if(!name && !residentId)invalid('대상');
  return {name,residentId:residentId as number|undefined};
}
function people(p:Person){
  return db().prepare(`SELECT id,name,birth_date AS birthDate FROM resident
    WHERE (? IS NULL OR replace(name,' ','')=?) AND (? IS NULL OR id=?) ORDER BY id`)
    .all(p.name??null,p.name?.replace(/\s/g,'')??null,p.residentId??null,p.residentId??null);
}
function details(residentId:number,date:string,serving:string,view:View,through=Infinity){
  const start=Date.parse(date+'T00:00:00+09:00')/1000;
  const stays=db().prepare(`SELECT id FROM admission WHERE resident_id=? AND admitted_at<?
    AND (discharged_at IS NULL OR discharged_at>?) ORDER BY admitted_at,id`).all(residentId,start+86400,start);
  const matches=(code:unknown)=>code===serving||code==='meal.'+serving;
  return stays.map(row=>{
    const admissionId=Number(row.id);
    return {admissionId,plans:view==='actual'?[]:(effective(admissionId,date).plan?.items??[]).filter(i=>matches(i.service_code)),
      records:view==='plan'?[]:listMeals(admissionId,date).meals.filter(r=>matches(r.serviceCode)&&Number(r.occurredAt)<=through)};
  });
}
export function legacyComparison(args:Record<string,unknown>){
  const date=day(args.date,'date'), serving=meal(args.meal);
  const hits=people(person({name:text(args.name,'name'),residentId:args.residentId}));
  return {people:hits,stays:hits.length===1?details(Number(hits[0].id),date,serving,'compare'):[]};
}

// Generate only the requested cross-products inside each group. UNION removes
// overlap between groups before applying the stable page order.
const slotsSql=`
WITH RECURSIVE targets AS (
 SELECT t.key target,t.value->>'id' id,m.value meal,t.value->'dates' dates,t.value->>'cutoff' cutoff
 FROM json_each(?) t,json_each(t.value,'$.meals') m
), ranges(id,meal,day,last) AS (
 SELECT id,meal,dates->>'from',dates->>'to' FROM targets WHERE dates->>'mode'='range'
 UNION ALL SELECT id,meal,date(day,'+1 day'),last FROM ranges WHERE day<last
), history AS (
 SELECT DISTINCT t.target,t.meal,date(r.occurred_at,'unixepoch','+9 hours') day
 FROM targets t JOIN admission a ON a.resident_id=t.id JOIN care_plan_version p ON p.admission_id=a.id
 JOIN care_plan_item i ON i.plan_id=p.id AND i.service_code IN(t.meal,'meal.'||t.meal)
 JOIN effective_meal_record r ON r.item_id=i.id WHERE t.dates->>'mode' IN ('recorded','until')
 AND (t.cutoff IS NULL OR r.occurred_at<=t.cutoff)
), slots(id,meal,day,cutoff) AS (
 SELECT id,meal,day,NULL FROM ranges
 UNION ALL SELECT t.id,t.meal,v.value,NULL FROM targets t,json_each(t.dates,'$.values') v WHERE t.dates->>'mode'='dates'
 UNION ALL SELECT t.id,t.meal,h.day,t.cutoff FROM targets t LEFT JOIN history h ON h.target=t.target AND h.meal=t.meal
 WHERE t.dates->>'mode' IN ('recorded','until')
) SELECT id,meal,day,CASE WHEN count(*)=count(cutoff) THEN max(cutoff) END cutoff
 FROM slots GROUP BY id,meal,day ORDER BY id,day,meal LIMIT ? OFFSET ?`;

export function groupedComparison(args:Record<string,unknown>){
  const view=args.view??'compare';
  if(view!=='actual'&&view!=='plan'&&view!=='compare'&&view!=='eaters')invalid('view');
  const page=args.page??1;
  if(typeof page!=='number'||!Number.isSafeInteger(page)||page<1||page>1000000)invalid('page');
  const groups:Group[]=array(args.groups,'groups',32).map(value=>{
    const g=object(value);
    if(g.all===true && Array.isArray(g.residents)&&g.residents.length)invalid('전체 대상과 지정 대상');
    return {all:g.all===true,residents:g.all===true?[]:array(g.residents,'residents',32).map(person),dates:dates(g.dates),
      meals:[...new Set(array(g.meals,'meals',4).map(meal))]};
  });
  const population=groups.some(g=>g.all)?db().prepare('SELECT id,name FROM resident ORDER BY id').all():[];
  const requestedSlots=groups.reduce((count,g)=>{
    const days=g.dates.mode==='range'?1+(Date.parse(g.dates.to)-Date.parse(g.dates.from))/86400000:
      g.dates.mode==='dates'?g.dates.values.length:1;
    return count+(g.all?population.length:g.residents.length)*g.meals.length*days;
  },0);
  if(requestedSlots>50000)invalid('조회 범위가 큽니다. 대상이나 기간');
  const names=new Map<number,string>();
  const targets=[];
  for(const [groupIndex,g] of groups.entries()){
    const through=g.dates.mode==='until'?cutoff(g.dates.to):null;
    if(g.all){
      for(const row of population){
        names.set(Number(row.id),String(row.name));
        targets.push({id:Number(row.id),dates:g.dates,meals:g.meals,cutoff:through});
      }
    }
    for(const [personIndex,p] of g.residents.entries()){
      const hits=people(p);
      if(hits.length!==1){
        const candidates=hits.length || !p.name || p.residentId ? hits : similarResidents(p.name);
        const kind=hits.length?'ambiguous':candidates.length?'similar':'missing';
        return {unresolved:{kind,groupIndex,personIndex,name:p.name,people:candidates},items:[],nextPage:null};
      }
      const id=Number(hits[0].id);
      names.set(id,String(hits[0].name));
      targets.push({id,dates:g.dates,meals:g.meals,cutoff:through});
    }
  }
  const pageSize=25;
  if(view==='eaters'){
    const rows=db().prepare(`WITH targets AS (
      SELECT t.value->>'id' id,t.value->'dates' dates,t.value->>'cutoff' cutoff,m.value meal FROM json_each(?) t,json_each(t.value,'$.meals') m
    ) SELECT DISTINCT a.resident_id AS residentId FROM targets t JOIN admission a ON a.resident_id=t.id
      JOIN care_plan_version p ON p.admission_id=a.id JOIN care_plan_item i ON i.plan_id=p.id AND i.service_code IN(t.meal,'meal.'||t.meal)
      JOIN effective_meal_record r ON r.item_id=i.id WHERE r.status='provided' AND r.intake IN ('less_than_half','half','half_or_more','full')
      AND (t.dates->>'mode'='recorded' OR (t.dates->>'mode'='until' AND r.occurred_at<=t.cutoff) OR date(r.occurred_at,'unixepoch','+9 hours') IN (SELECT value FROM json_each(t.dates,'$.values'))
      OR date(r.occurred_at,'unixepoch','+9 hours') BETWEEN t.dates->>'from' AND t.dates->>'to')
      ORDER BY residentId LIMIT ? OFFSET ?`).all(JSON.stringify(targets),pageSize+1,(page-1)*pageSize);
    return {eaters:rows.slice(0,pageSize).map(r=>({residentId:r.residentId,name:names.get(Number(r.residentId))})),view,nextPage:rows.length>pageSize?page+1:null};
  }
  const slots=db().prepare(slotsSql).all(JSON.stringify(targets),pageSize+1,(page-1)*pageSize);
  const items=slots.slice(0,pageSize).map(slot=>({
    residentId:Number(slot.id),name:names.get(Number(slot.id)),date:slot.day,meal:slot.meal,
    stays:slot.day?details(Number(slot.id),String(slot.day),String(slot.meal),view,slot.cutoff==null?Infinity:Number(slot.cutoff)):[]
  }));
  return {items,view,nextPage:slots.length>pageSize?page+1:null};
}
