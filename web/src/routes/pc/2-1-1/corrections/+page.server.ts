import {error,fail,redirect} from '@sveltejs/kit';
import {randomUUID} from 'node:crypto';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import {mealStaff} from '#lib/server/pc/meal-staff.ts';
import type {Actions,PageServerLoad} from './$types';
type Actual={status:string;actualDiet:string|null;actualHelp:string|null;intake:string|null;reason:string|null;performer:string|null;proxyReason:string|null;observation:string|null;actionTaken:string|null};
type Audit={mealId:number;latest:Actual&{revision:number;recorder:string;occurredAt:number};history:{revision:number;correctedBy:string;correctedAt:number;previous:Actual;actual:Actual;reason:string}[]};
function id(value:unknown){if(!/^[1-9]\d*$/.test(String(value)))error(400,'식사 번호를 확인해 주세요.');return String(value);}
export const load:PageServerLoad=async({cookies,fetch,url,setHeaders})=>{
  const staff=authenticatedStaff(cookies);if(!staff)redirect(303,'/');
  setHeaders({'cache-control':'no-store'});
  const mealId=id(url.searchParams.get('mealId'));
  const res=await fetch('/api/meals/'+mealId+'/corrections');
  const reply=await res.json();if(!res.ok)error(res.status,reply.error.message);
  return {audit:reply as Audit,staff:mealStaff(staff.id),key:randomUUID()};
};
export const actions:Actions={default:async({request,url,cookies,fetch})=>{
  if(!authenticatedStaff(cookies))redirect(303,'/');
  const f=await request.formData(),mealId=id(f.get('mealId')),actual:Record<string,unknown>={status:f.get('status')};
  for(const key of ['actualDiet','actualHelp','intake','reason','observation','actionTaken','performer','proxyReason'])if(f.get(key))actual[key]=f.get(key);
  const res=await fetch('/api/meals/'+mealId+'/corrections',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({expectedRevision:Number(f.get('revision')),actual,reason:f.get('changeReason'),requestId:f.get('requestId')})});
  const reply=await res.json();if(!res.ok)return fail(res.status,{message:reply.error.message});
  redirect(303,url.pathname+'?mealId='+mealId);
}};
