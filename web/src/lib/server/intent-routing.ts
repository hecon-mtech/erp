import catalog from '../../../codemode/operations.json' with {type:'json'};
import type {Workflow} from './workflow-intent.ts';

type Route = {name:string;domain:string;action:string;objective:string};
export function businessTool(operation:string){
  if(operation==='meal.compare')return 'compare_meal';
  if(operation==='residents.list')return 'list_residents';
  return 'care_'+operation.replaceAll('.','_');
}
const routes:Route[]=catalog.map(op=>({name:businessTool(op.operation), ...op.intent,objective:[op.intent.action,op.intent.domain,op.description].join(' · ')}));
export function permittedRoutes(names:string[]){
  return routes.filter(route=>names.includes(route.name));
}

// A numbered direct object identifies the record being acted on. References
// used as evidence for another task do not identify its destination.
const recordLabels:Record<string,string[]>={
  batchId:['자료 이전 작업','이전 작업','이관 작업','가져오기 배치'],admissionId:['입소 건','입소번호'],
  assessmentId:['평가'],planVersionId:['계획 버전'],fileId:['서류'],outingId:['외출'],
  reportId:['보관본'],shareId:['공유 링크','링크'],mealId:['식사 기록'],recordId:['원기록']
};
export function numberedTarget(utterance:string){
  const match=utterance.trim().match(/([가-힣 ]+?)\s*(\d+)번(?:을|를)\s*(?:조회|확인|확정|취소|회수|정정|변경|완료)(?:해|하|할|시켜|처리|해줘|해요|$)[^\s]*[.!?]?$/);
  if(!match)return;
  const target=match[1].trim();
  return Object.entries(recordLabels).find(([,labels])=>labels.some(label=>target===label||target.endsWith(' '+label)))?.[0];
}

export function matchNumberedTarget(route:Route|undefined,options:Route[],utterance:string){
  if(!route)return;
  const field=numberedTarget(utterance);
  if(!field)return route;
  const compatible=options.filter(r=>r.action===route.action && catalog.some(op=>
    businessTool(op.operation)===r.name && (op.required as readonly string[]).includes(field)));
  if(compatible.includes(route))return route;
  return compatible.length===1?compatible[0]:undefined;
}

export type Interpretation={
  flow:'new'|'continue'|'cancel'|'clarify';
  action:string;
  domain:string;
  menu:string|null;
  objective?:string;
  conditions:{kind:string;quote:string}[];
};

export function candidateNames(intent:Interpretation, routes:Route[], available:string[], prior?:Workflow){
  if(intent.flow==='cancel')return ['cancel_task'];
  if(intent.flow==='clarify')return ['ask_staff'];
  const matches=routes.filter(r=>r.action===intent.action && r.domain===intent.domain &&
    (!intent.objective || r.objective===intent.objective));
  if(intent.flow==='continue' && prior){
    const active=businessTool(prior.operation);
    const route=routes.find(r=>r.name===active);
    if(route && (!intent.objective || matches.includes(route)) && (intent.action==='미정'||route.action===intent.action) && (intent.domain==='미정'||route.domain===intent.domain))
      return [active,...['answer_pending','select_entire_scope'].filter(n=>available.includes(n))];
  }
  return matches.map(r=>r.name);
}

// Korean date ranges commonly omit the repeated month in the end date.
// Only bind the pair when both bounds occur together in the employee's text.
export function explicitPeriod(utterance:string,today:string){
  const matches=[...utterance.matchAll(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일부터\s*(?:(\d{4})년\s*)?(?:(\d{1,2})월\s*)?(\d{1,2})일까지/g)];
  if(matches.length!==1)return;
  const [quote,startYear,startMonth,startDay,endYear,endMonth,endDay]=matches[0];
  const year=startYear??today.slice(0,4);
  const date=(y:string,m:string,d:string)=>[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');
  return {from:date(year,startMonth,startDay),to:date(endYear??year,endMonth??startMonth,endDay),quote};
}
