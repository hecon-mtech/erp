import {error,fail,redirect} from '@sveltejs/kit';
import {randomUUID} from 'node:crypto';
import type {Actions,PageServerLoad} from './$types';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import {workspaceByCode,menuTitles} from '#lib/pc/workspaces.ts';
import type {corrections} from '#lib/server/pc/workspace.ts';

export const load:PageServerLoad=async({url,fetch,cookies,setHeaders})=>{
  if(!authenticatedStaff(cookies))redirect(303,'/');
  setHeaders({'cache-control':'no-store'});
  const code=url.searchParams.get('menu')??'',id=url.searchParams.get('id')??'';
  const menu=workspaceByCode.get(code);
  if(!menu?.fields||!/^\d+$/.test(id))error(400,'원기록을 선택해 주세요.');
  const response=await fetch('/api/pc-workspaces/'+code+'/records/'+id+'/corrections');
  const result=await response.json();if(!response.ok)error(response.status,result.error.message);
  return {menu,title:menuTitles.get(code),row:result as ReturnType<typeof corrections>,requestId:randomUUID()};
};
export const actions:Actions={save:async({request,url,fetch,cookies})=>{
  if(!authenticatedStaff(cookies))redirect(303,'/');
  const f=await request.formData(),menu=workspaceByCode.get(String(f.get('menu')));
  if(!menu?.fields)error(404);
  const recordId=String(f.get('id'));
  if(!/^\d+$/.test(recordId))error(400);
  const values:Record<string,string|number>={};
  for(const field of menu.fields){const raw=String(f.get(field.key)??'').trim();if(raw)values[field.key]=field.type==='number'?Number(raw):raw;}
  const response=await fetch('/api/pc-workspaces/'+menu.code+'/records/'+recordId+'/corrections',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({expectedRevision:Number(f.get('revision')),cancelled:f.get('cancelled')==='on',reason:f.get('reason'),requestId:f.get('requestId'),values})});
  if(!response.ok)return fail(response.status,{message:(await response.json()).error.message});
  redirect(303,url.pathname+'?'+new URLSearchParams({menu:menu.code,id:recordId}));
}};
