import {error,fail,redirect} from '@sveltejs/kit';
import {randomUUID} from 'node:crypto';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import type {Actions,PageServerLoad} from './$types';
import type {reviewDay,reviewMonth,archivedReport} from '#lib/server/reviews/service.ts';

export const load:PageServerLoad=async({url,cookies,fetch,setHeaders})=>{
  if(!authenticatedStaff(cookies))redirect(303,'/');
  setHeaders({'cache-control':'no-store'});
  async function read(path:string){
    const r=await fetch(path);const v=await r.json();if(!r.ok)error(r.status,v.error.message);
    return v;
  }
  const resident=url.searchParams.get('residentId')??'';
  const date=url.searchParams.get('date')??new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const archiveId=url.searchParams.get('reportId');
  const path='/api/care-review/';
  const people:{residentId:number;name:string;birthDate:string}[]=(await read('/api/residents')).residents;
  const daily:ReturnType<typeof reviewDay>|null=resident?await read(path+'day?'+new URLSearchParams({residentId:resident,date})):null;
  const monthly:ReturnType<typeof reviewMonth>|null=resident?await read(path+'month?'+new URLSearchParams({residentId:resident,month:date.slice(0,7)})):null;
  const archive:ReturnType<typeof archivedReport>|null=archiveId?await read(path+'archive?'+new URLSearchParams({reportId:archiveId})):null;
  return {resident,date,archiveId,people,daily,monthly,archive,requestId:randomUUID()};
};
export const actions:Actions={save:async({request,cookies,fetch})=>{
  if(!authenticatedStaff(cookies))redirect(303,'/');
  const f=await request.formData(),v=(k:string)=>String(f.get(k)??''),kind=v('kind');
  if(!['day','month','archive'].includes(kind))error(404);
  const context=new URLSearchParams({residentId:v('residentId'),date:v('date')});
  const fields:Record<string,unknown>={requestId:v('requestId')};
  if(kind==='archive'){
    Object.assign(fields,{reportId:Number(v('reportId')),date:v('receivedOn'),recipient:v('recipient'),evidence:v('evidence')});
    context.set('reportId',v('reportId'));
  }else{
    Object.assign(fields,{residentId:Number(v('residentId')),expectedVersion:v('version'),fingerprint:v('fingerprint')});
    if(kind==='day')Object.assign(fields,{date:v('date'),confirmed:v('confirmed')==='on',note:v('note'),layout:v('layout')||'lines',exceptionReason:v('exceptionReason')||undefined});
    else fields.month=v('date').slice(0,7);
  }
  if(v('reason'))fields.reason=v('reason');
  const response=await fetch('/api/care-review/'+kind,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(fields)});
  const result=await response.json();if(!response.ok)return fail(response.status,{message:result.error.message});
  if(kind==='month')context.set('reportId',String(result.reportId));
  redirect(303,'/pc/reviews?'+context);
}};
