import {error,fail,redirect,type RequestEvent} from '@sveltejs/kit';

type Item = {service_code:string;assistance_level:string;frequency:string;count:number;
  scheduled_time:string;effective_from:string;effective_until:string|null;responsible_role:string;note:string|null;planned_diet:string|null};
export type PcPlan={id:number;admission_id:number;revision:number;status:string;version_no:number;effective_from:string;effective_until:string|null;items:Item[];assessmentIds:number[]};
function numberId(value:unknown){
  if(!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(Number(value)))error(400,'대상 번호를 확인해 주세요.');
  return Number(value);
}
const toInput=(i:Item)=>({serviceCode:i.service_code,assistanceLevel:i.assistance_level,frequency:i.frequency,count:i.count,
  scheduledTime:i.scheduled_time,effectiveFrom:i.effective_from,effectiveUntil:i.effective_until,responsibleRole:i.responsible_role,note:i.note,plannedDiet:i.planned_diet});
export async function savePcPlan(event:RequestEvent,f:FormData){
  const v=(key:string)=>String(f.get(key)??'').trim();
  const action=v('action'),admissionId=numberId(v('admissionId'));
  const fields:Record<string,unknown>={requestId:v('requestId')};
  let path:string, method='POST', planId:number|null=null;
  if(action==='plan-create'){
    path='/api/admissions/'+admissionId+'/care-plans';
    fields.effectiveFrom=v('effectiveFrom');
    if(v('effectiveUntil'))fields.effectiveUntil=v('effectiveUntil');
    if(v('previousVersionId')){fields.previousVersionId=numberId(v('previousVersionId'));fields.changeReason=v('changeReason');}
    fields.assessmentIds=f.getAll('assessmentIds').map(numberId);
  }else{
    planId=numberId(v('planId'));path='/api/care-plans/'+planId;
    fields.expectedRevision=numberId(v('revision'));
    const read=await event.fetch(path);const p=await read.json() as PcPlan;
    if(!read.ok)error(read.status,'계획을 조회할 수 없습니다.');
    if(p.admission_id!==admissionId)return fail(400,{message:'선택한 입소 건의 계획을 확인해 주세요.'});
    if(action==='plan-confirm'){
      if(f.get('reviewPeriod')!=='on')return fail(400,{message:'계획 적용 기간을 확인해 주세요.'});
      path+='/confirm';fields.reviewPeriod=true;
    }else if(action==='plan-append'){
      method='PATCH';
      const item:Record<string,unknown>={};
      for(const key of ['serviceCode','assistanceLevel','frequency','scheduledTime','responsibleRole','plannedDiet','note','effectiveFrom','effectiveUntil'])
        if(v(key))item[key]=v(key);
      item.count=numberId(v('count'));
      fields.items=[...p.items.map(toInput),item];
    }else error(400);
  }
  const response=await event.fetch(path,{method,headers:{'content-type':'application/json'},body:JSON.stringify(fields)});
  const data=await response.json();
  if(!response.ok)return fail(response.status,{message:data.error.message});
  redirect(303,event.url.pathname+'?'+new URLSearchParams({mode:'plan',planId:String(planId??data.planVersionId),admissionId:String(admissionId),date:v('date')}));
}
