import {db} from '../db.ts';
import {day,instant,CareError} from './input.ts';
import {validateDischarge} from './service.ts';

type Fields=Record<string,unknown>;
export function reviewDischarge(fields:Fields,utterance:string,previous:Fields={}){
  const typedResident=utterance.match(/(?:수급자|환자)(?:\s*번호)?\s*#?\s*(\d+)\s*번?/);
  if(typedResident){
    fields.residentId=Number(typedResident[1]);
    if(previous.residentId!==fields.residentId)delete fields.admissionId;
  }
  const {residentId,admissionId,name}=fields;
  if(!residentId&&!name&&admissionId!=null && previous.admissionId!==admissionId &&
    !/입소\s*(?:건|번호)/.test(utterance)){
    const collision=db().prepare('SELECT 1 FROM resident WHERE id=?').get(Number(admissionId));
    if(collision){
      delete fields.admissionId;
      return {missing:['residentId'],message:admissionId+'번은 수급자 번호인가요, 입소 건 번호인가요? 예를 들어 “수급자 '+admissionId+'번”이라고 알려주세요.'};
    }
  }
  if(!residentId && !admissionId && !name)
    return {missing:['residentId'],message:'퇴소할 수급자의 이름이나 수급자 번호를 알려주세요.'};

  const rows=db().prepare(`SELECT r.id residentId,r.name,a.id admissionId
    FROM resident r LEFT JOIN admission a ON a.resident_id=r.id AND a.discharged_at IS NULL
    WHERE (? IS NULL OR r.id=?) AND (? IS NULL OR a.id=?) AND (? IS NULL OR replace(r.name,' ','')=?) ORDER BY r.id,a.id`)
    .all(residentId==null?null:Number(residentId),residentId==null?null:Number(residentId),
      admissionId==null?null:Number(admissionId),admissionId==null?null:Number(admissionId),
      name==null?null:String(name),name==null?null:String(name).replace(/\s/g,''));
  if(rows.length!==1||!rows[0].admissionId){
    const label=rows.length===1?rows[0].name+' 어르신':admissionId?'입소 건 '+admissionId+'번':'지정한 수급자';
    const message=rows.length>1?'대상이 여러 건입니다. 수급자 번호와 입소 건을 확인해 주세요.':label+'에 해당하는 퇴소 처리 가능한 입소 건이 없습니다. 수급자 목록에서 입소 상태를 확인해 주세요.';
    for(const k of ['residentId','admissionId','name'])delete fields[k];
    return {missing:['residentId'],message};
  }
  const row=rows[0];
  fields.admissionId=Number(row.admissionId);
  const label=row.name+' 어르신 (수급자 '+row.residentId+'번 · 입소 건 '+row.admissionId+'번)';
  let value=String(fields.dischargedAt??'');
  // A date alone is a partial answer. Never promote a model-supplied default clock to a fact.
  const clockGiven=/(?:\d{1,2}\s*[:시]|자정|정오|지금|현재 시각)/.test(utterance);
  const priorDay=String(previous.dischargedAt??'').slice(0,10);
  const clock=utterance.trim().match(/^(?:(오전|오후)\s*)?(\d{1,2})(?:시(?:\s*(\d{1,2})분)?|:(\d{2}))[.!]?$/);
  if(clock && /^\d{4}-\d{2}-\d{2}$/.test(priorDay)){
    const [,period,hour,minute,clockMinute]=clock;
    const h=Number(hour);
    if((!period && h<24)||(period && h>=1 && h<=12)){
      const hours=period?h%12+(period==='오후'?12:0):h;
      value=priorDay+'T'+String(hours).padStart(2,'0')+':'+(minute??clockMinute??'00').padStart(2,'0');
    }
  }
  if(/^\d{4}-\d{2}-\d{2}$/.test(priorDay) && /^\d{1,2}:\d{2}/.test(value))value=priorDay+'T'+value.padStart(5,'0');
  const localTime=value.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/);
  if(localTime){
    const [,date,h,m,s='00',zone='+09:00']=localTime;
    value=date+'T'+h.padStart(2,'0')+':'+m+':'+s+zone;
  }
  const dateOnly=value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if(dateOnly && !clockGiven && previous.dischargedAt!==value)value=dateOnly;
  if(value)fields.dischargedAt=value;
  if(!value || value.length===10){
    if(value)day(value,'퇴소 날짜');
    return {missing:['dischargedAt'],message:value?label+'의 퇴소 날짜는 '+value+'입니다. 몇 시에 퇴소하셨나요?':label+'의 퇴소 날짜와 시각을 알려주세요.'};
  }
  try{
    const at=instant(value,'퇴소 일시');
    validateDischarge(Number(row.admissionId),value);
    const local=new Date((at+9*3600)*1000).toISOString().slice(0,19).replace('T',' ');
    return {missing:[],message:label+'의 퇴소를 처리할까요?\n퇴소 일시 · '+local+' (시설 시간)'};
  }catch(e){
    if(!(e instanceof CareError))throw e;
    delete fields.dischargedAt;
    return {missing:['dischargedAt'],message:label+' · '+e.message+' 퇴소 날짜와 시각을 다시 알려주세요.'};
  }
}
