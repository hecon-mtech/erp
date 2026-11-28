import {randomUUID} from 'node:crypto';
import {error,fail,redirect} from '@sveltejs/kit';
import {mealStaff} from '#lib/server/pc/meal-staff.ts';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import type {batchOptions} from '#lib/server/care/meal-batch.ts';
import type {Actions,PageServerLoad} from './$types';

export const load:PageServerLoad=async({cookies,fetch,url,setHeaders})=>{
  const staff=authenticatedStaff(cookies);if(!staff)redirect(303,'/');
  setHeaders({'cache-control':'no-store'});
  const date=url.searchParams.get('date')??new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const meal=url.searchParams.get('meal')??'lunch';
  const response=await fetch('/api/meal-batch?'+new URLSearchParams({date,meal}));
  const result=await response.json();if(!response.ok)error(response.status,result.error.message);
  return {staff:mealStaff(staff.id),batch:result as ReturnType<typeof batchOptions>,requestId:randomUUID()};
};
export const actions:Actions={
  default:async({request,fetch,cookies,url})=>{
    if(!authenticatedStaff(cookies))redirect(303,'/');
    const f=await request.formData(),date=String(f.get('date')??''),meal=String(f.get('meal')??'');
    const selected=f.getAll('selected').map(String);
    if(!selected.length||selected.some(k=>!/^\d+:\d+$/.test(k))||new Set(selected).size!==selected.length)
      return fail(400,{message:'저장할 수급자와 식사 계획을 선택해 주세요.'});
    const entries=selected.map(key=>{
      const [admissionId,planItemId]=key.split(':').map(Number),read=(name:string)=>String(f.get(key+'.'+name)??'').trim();
      const entry:Record<string,unknown>={admissionId,planItemId,occurredAt:date+'T'+read('time')+':00+09:00',status:read('status')};
      for(const name of ['actualDiet','actualHelp','intake','reason','observation','actionTaken','performer','proxyReason'])if(read(name))entry[name]=read(name);
      return entry;
    });
    const response=await fetch('/api/meal-batch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({date,meal,entries,requestId:f.get('requestId')})});
    const result=await response.json();
    if(!response.ok)return fail(response.status,{message:result.error.message});
    redirect(303,url.pathname+'?'+new URLSearchParams({date,meal}));
  }
};
