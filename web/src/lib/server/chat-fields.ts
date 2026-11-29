import type { ChatField } from '../chat/field-types.ts';
import { facilityDate } from '../chat/field-types.ts';
import { day, instant, invalid } from './care/input.ts';
import { workspaceByCode } from '../pc/workspaces.ts';

export const fieldLabels:Record<string,string>={
  operation:'업무',date:'기준일',residentId:'수급자 번호',admissionId:'입소 건 번호',admittedAt:'입소 일시',dischargedAt:'퇴소 일시',
  effectiveAt:'적용 일시',departedAt:'출발 일시',returnedAt:'복귀 일시',occurredAt:'발생 일시',at:'기준 시각',
  birthDate:'생년월일',assessedOn:'평가일',effectiveOn:'적용일',effectiveFrom:'적용 시작일',approvedOn:'승인일',
  expiresOn:'만료일',validUntil:'유효 종료일',scheduledOn:'예정일',occurredOn:'발생일',from:'시작일',to:'종료일',
  name:'이름',subjectId:'대상 번호',grade:'인정 등급',roomName:'생활실',templateVersionId:'평가 양식 번호',
  assessmentId:'평가 번호',expectedRevision:'현재 수정 차수',answers:'응답 목록',planVersionId:'계획 번호',
  year:'연도',half:'반기',meal:'끼니',status:'상태',kind:'구분',outingId:'외출 건 번호',participant:'상담 대상',
  summary:'내용',menu:'업무 메뉴 번호',values:'업무 값',metadata:'부가 정보',evidence:'증빙',fileId:'서류 번호',
  stage:'단계',expectedVersion:'현재 버전',fingerprint:'검토 원본 식별값',confirmed:'확인 여부',month:'대상 월',
  reportId:'보관본 번호',recipient:'수령인',minimum:'최소 횟수',source:'자료 출처',rows:'자료 행',
  batchId:'일괄 작업 번호',action:'처리 구분',recordId:'원기록 번호',reason:'사유',grantId:'승인 번호',
  scope:'범위',linkDigest:'링크 해시',proofDigest:'확인 코드 해시',shareId:'공유 번호',toolCode:'양식 코드',
  title:'제목',type:'유형',expectedPreviousVersion:'이전 버전',authority:'승인자',sourceRef:'근거 자료',
  items:'항목 목록',entries:'기록 목록',mealId:'식사 원기록 번호',actual:'실제 기록',residents:'수급자',meals:'끼니'
};
const days=new Set('date birthDate assessedOn effectiveOn effectiveFrom approvedOn expiresOn validUntil scheduledOn occurredOn from to'.split(' '));
export function isInstant(key:string){return key==='at'||key.endsWith('At');}
export function chatFields(keys:string[],schema:Record<string,string|undefined>,args:Record<string,unknown>):ChatField[]{
  const menu=workspaceByCode.get(String(args.menu));
  return keys.map(key=>{
    const spec=key.startsWith('values.')?menu?.fields?.find(f=>f.key===key.slice(7)):undefined;
    const type=spec?.type??(days.has(key)?'date':isInstant(key)?'datetime':key==='month'?'month':schema[key]??'text');
    return {key,label:spec?.label??fieldLabels[key]??key,type:(['number','integer','boolean','choice','object','array','time','month','date','datetime'].includes(type)?type:'text') as ChatField['type'],
      options:spec?.options?[...spec.options]:undefined,initial:typeof args[key]==='string'?String(args[key]):undefined};
  });
}
export function inputFormFields(operation:string, keys:string[], schema:Record<string,string|undefined>, args:Record<string,unknown>){
  const fields=chatFields(keys,schema,args);
  if(!keys.length)return fields;
  // Business rules can require one of several catalog fields, depending on the record.
  const supplements:Record<string,string[]>={
    'plan.create':['assessmentIds','previousVersionId','changeReason'], 'plan.edit':['items','assessmentIds'],
    'migration.preview':['entity'], 'forms.install':['category'], 'plan.confirm':['reviewPeriod'], 'review.closeMonth':['reason'], 'review.confirmDay':['reason','exceptionReason','note'],
    'meal.record':['actualDiet','actualHelp','intake','reason']
  };
  if(operation!=='workspace.record'){
    const structured=Object.keys(schema).filter(k=>['array','object'].includes(schema[k]??'') && args[k]!=null);
    const extra=[...new Set([...(supplements[operation]??[]),...structured])].filter(k=>!keys.includes(k));
    return [...fields,...chatFields(extra,schema,args).map(f=>({...f,optional:true,
      initial:args[f.key]==null?undefined:typeof args[f.key]==='object'?JSON.stringify(args[f.key]):String(args[f.key])}))];
  }
  const values=(args.values??{}) as Record<string,unknown>;
  const menu=workspaceByCode.get(String(args.menu));
  const optional=menu?.fields?.filter(f=>!keys.includes('values.'+f.key))??[];
  return [...fields,...chatFields(optional.map(f=>'values.'+f.key),schema,args).map(f=>({...f,optional:true,initial:values[f.key.slice(7)]==null?undefined:String(values[f.key.slice(7)])}))];
}
export function fieldPatch(specs:ChatField[],input:unknown){
  if(!input||typeof input!=='object'||Array.isArray(input))invalid('입력 항목');
  const data=input as Record<string,unknown>,patch:Record<string,unknown>={};
  if(Object.keys(data).some(k=>!specs.some(s=>s.key===k)))invalid('요청하지 않은 항목');
  for(const {key,type,label,options,optional} of specs){
    const v=data[key];if(optional && (v==null||v==='')){
      if(v==='' && key.startsWith('values.'))patch.values={...patch.values as Record<string,unknown>,[key.slice(7)]:undefined};
      continue;
    }
    if(typeof v!=='string'||!v.trim())invalid(label);
    let value:unknown=v.trim();
    if(type==='date')day(v,label);
    if(type==='datetime')instant(v,label);
    if(type==='integer'||type==='number'){value=Number(v);if(!Number.isFinite(value)||type==='integer'&&!Number.isSafeInteger(value))invalid(label);}
    if(type==='choice'&&!options?.includes(v))invalid(label);
    if(type==='boolean'){if(!['true','false'].includes(v))invalid(label);value=v==='true';}
    if(type==='object'||type==='array'){try{value=JSON.parse(v);}catch{invalid(label);}if(!value||typeof value!=='object'||Array.isArray(value)!==(type==='array'))invalid(label);}
    if(key.startsWith('values.')){
      patch.values={...patch.values as Record<string,unknown>,[key.slice(7)]:value};
    }
    else patch[key]=value;
  }
  return patch;
}

// Only consume an unambiguous answer to the one outstanding temporal field.
export function temporalReply(key:string,utterance:string,prior:unknown,now=Date.now()){
  if(!days.has(key)&&!isInstant(key))return;
  const s=utterance.trim().replace(/[.!。]$/,'').trim();
  const m=s.match(/^(?:(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일|(\d{4})[-/](\d{1,2})[-/](\d{1,2}))$/);
  let date;
  if(m){date=[m[1]??m[4],m[2]??m[5],m[3]??m[6]].map(x=>x.padStart(2,'0')).join('-');day(date,fieldLabels[key]);}
  if(['오늘','지금','현재'].includes(s)){
    if(isInstant(key)&&s!=='오늘')return new Date(now+9*3600_000).toISOString().slice(0,19)+'+09:00';
    date=facilityDate(now);
  }
  if(date)return date;
  const t=s.match(/^(?:(오전|오후)\s*)?(\d{1,2})(?:시(?:\s*(\d{1,2})분)?|:(\d{2}))$/);
  if(isInstant(key)&&t&&typeof prior==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(prior)){
    const h=Number(t[2]),min=Number(t[3]??t[4]??0);if(h>23||min>59||t[1]&&(h<1||h>12))invalid('시각');
    return prior+'T'+String(t[1]?h%12+(t[1]==='오후'?12:0):h).padStart(2,'0')+':'+String(min).padStart(2,'0')+':00+09:00';
  }
}
