import {randomUUID} from 'node:crypto';
import {error,fail,redirect} from '@sveltejs/kit';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import type {Actions,PageServerLoad} from './$types';

type Version={id:number;tool_code:string;title:string;assessment_type:string;version:number;effectiveOn:string|null};
type Details=Version&{category:string|null;approval:{approvedOn:string;effectiveOn:string;authority:string;sourceRef:string}|null;
  items:{item_code:string;prompt:string;domain:string;value_type:string;required_role:string;required:number}[]};
export const load:PageServerLoad=async({cookies,fetch,url,setHeaders})=>{
  if(!authenticatedStaff(cookies))redirect(303,'/');
  setHeaders({'cache-control':'no-store'});
  const r=await fetch('/api/assessment-templates');
  if(!r.ok)error(r.status,'양식을 조회할 수 없습니다.');
  const versions:Version[]=await r.json();
  const selected=url.searchParams.get('templateVersionId');
  let template:Details|null=null;
  if(selected){
    if(!/^[1-9]\d*$/.test(selected))error(400,'양식 번호를 확인해 주세요.');
    const res=await fetch('/api/assessment-templates/'+selected);
    if(!res.ok)error(res.status,'선택한 양식을 조회할 수 없습니다.');
    template=await res.json();
  }
  return {versions:versions.filter(v=>v.effectiveOn),template,requestId:randomUUID()};
};
export const actions:Actions={
  default:async({cookies,request,fetch,url})=>{
    if(!authenticatedStaff(cookies))redirect(303,'/');
    const f=await request.formData();
    const columns=['itemCode','domain','prompt','valueType','requiredRole','required'] as const;
    const columnsData=columns.map(k=>f.getAll(k));
    if(columnsData.some(c=>c.length!==columnsData[0].length))return fail(400,{message:'문항별 입력 항목을 확인해 주세요.'});
    const items=columnsData[0].map((_,i)=>Object.fromEntries(columns.map((k,j)=>[k,k==='required'?columnsData[j][i]==='yes':columnsData[j][i]])));
    const fields:Record<string,unknown>={items,expectedPreviousVersion:Number(f.get('previousVersion'))};
    for(const k of ['toolCode','title','type','approvedOn','effectiveOn','authority','sourceRef','requestId'])fields[k]=f.get(k);
    if(fields.type==='basic')fields.category=f.get('category');
    const res=await fetch('/api/assessment-templates',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(fields)});
    const result=await res.json();
    if(!res.ok)return fail(res.status,{message:result.error.message});
    redirect(303,url.pathname+'?templateVersionId='+result.templateVersionId);
  }
};
