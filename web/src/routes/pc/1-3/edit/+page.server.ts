import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { randomUUID } from 'node:crypto';
import { savePcPlan,type PcPlan } from '#lib/server/pc/plan-entry.ts';
import { authenticatedStaff } from '#lib/server/staff-session.ts';
import type {Actions,PageServerLoad} from './$types';

type Template={id:number;title:string};
type Item={item_code:string;prompt:string;value_type:string;required:number;required_role:string};
type Assessment={id:number;template_id:number;admission_id:number;assessed_on:string;revision:number;status:string;answers:{item_code:string;value:string|number|boolean;raw_score:number|null}[]};
type Resident={residentId:number;name:string;birthDate:string;admissionId:number|null};
function positive(value:unknown){
  if(!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)))error(400,'번호를 확인해 주세요.');
  return Number(value);
}
function requireLogin(event:RequestEvent){
  if(!authenticatedStaff(event.cookies))redirect(303,'/');
}
async function get<T>(fetcher:RequestEvent['fetch'],path:string):Promise<T>{
  const result=await fetcher(path);
  const data=await result.json();
  if(!result.ok)error(result.status,data.error?.message??'조회할 수 없습니다.');
  return data;
}
export const load:PageServerLoad=async(event)=>{
  requireLogin(event);
  event.setHeaders({'cache-control':'no-store'});
  const {fetch,url}=event;
  const date=url.searchParams.get('date')??new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const at=date+'T23:59:59+09:00';
  const [templates,roster]=await Promise.all([
    get<Template[]>(fetch,'/api/assessment-templates'),
    get<{residents:Resident[]}>(fetch,'/api/residents?'+new URLSearchParams({at}))
  ]);
  const stays=roster.residents.filter(r=>r.admissionId!==null);
  const id=url.searchParams.get('assessmentId');
  const assessment=id?await get<Assessment>(fetch,'/api/assessments/'+positive(id)):null;
  const items=assessment?(await get<{items:Item[]}>(fetch,'/api/assessment-templates/'+assessment.template_id)).items:[];
  const selected=url.searchParams.get('admissionId');
  const stay=assessment?.admission_id??(selected?positive(selected):null);
  const assessments=stay?await get<Assessment[]>(fetch,'/api/admissions/'+stay+'/assessments'):[];
  const mode=url.searchParams.get('mode');
  const planId=url.searchParams.get('planId');
  const plan=mode==='plan' && planId?await get<PcPlan>(fetch,'/api/care-plans/'+positive(planId)):null;
  if(plan && plan.admission_id!==stay)error(400,'입소 건과 계획 번호를 확인해 주세요.');
  return {templates,stays,items,assessment,assessments,stay,date,mode,plan,requestId:randomUUID()};
};
export const actions:Actions={
  default:async(event)=>{
    requireLogin(event);
    const f=await event.request.formData();
    const action=f.get('action');
    if(String(action).startsWith('plan-'))return savePcPlan(event,f);
    const fields:Record<string,unknown>={requestId:f.get('requestId')};
    if(f.get('changeReason'))fields.changeReason=f.get('changeReason');
    let path:string;
    let id:number|null=null;
    let method='POST';
    if(action==='create'){
      path='/api/admissions/'+positive(f.get('admissionId'))+'/assessments';
      fields.templateVersionId=positive(f.get('templateVersionId'));
      fields.assessedOn=f.get('date');
      if(f.get('priorAssessmentId'))fields.priorAssessmentId=positive(f.get('priorAssessmentId'));
    }else{
      id=positive(f.get('assessmentId'));
      path='/api/assessments/'+id;
      fields.expectedRevision=positive(f.get('revision'));
      if(action==='complete')path+='/complete';
      else if(action==='answer'){
        method='PATCH';
        const assessment=await get<Assessment>(event.fetch,path);
        const template=await get<{items:Item[]}>(event.fetch,'/api/assessment-templates/'+assessment.template_id);
        const item=template.items.find(i=>i.item_code===f.get('itemCode'));
        if(!item)return fail(400,{message:'양식에 있는 문항을 선택해 주세요.'});
        const raw=f.get('answer');
        if(typeof raw!=='string'||!raw.trim())return fail(400,{message:'답변을 입력해 주세요.'});
        if(item.value_type==='boolean'&&!['true','false'].includes(raw))return fail(400,{message:'예 또는 아니요를 선택해 주세요.'});
        const value=item.value_type==='number'?Number(raw):item.value_type==='boolean'?raw==='true':raw;
        const rawScore=f.get('rawScore');
        if(typeof rawScore==='string' && rawScore.trim()!=='' && !Number.isFinite(Number(rawScore)))return fail(400,{message:'원점수를 숫자로 입력해 주세요.'});
        fields.answers=[{itemCode:item.item_code,value,...(typeof rawScore==='string'&&rawScore.trim()!==''?{rawScore:Number(rawScore)}:{})}];
      }else error(400,'저장 동작을 확인해 주세요.');
    }
    const response=await event.fetch(path,{method,headers:{'content-type':'application/json'},body:JSON.stringify(fields)});
    const result=await response.json();
    if(!response.ok)return fail(response.status,{message:result.error?.message??'저장할 수 없습니다.'});
    const query=new URLSearchParams({assessmentId:String(id??result.assessmentId),date:String(f.get('date'))});
    redirect(303,event.url.pathname+'?'+query);
  }
};
