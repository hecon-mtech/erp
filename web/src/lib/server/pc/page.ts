import {error,fail,redirect,type RequestEvent} from '@sveltejs/kit';
import {defaultPeriod,type AnnualCheck} from './periods.ts';
import type {caseCandidates} from './case-candidates.ts';
import {db} from '../db.ts';
import {authenticatedStaff} from '../staff-session.ts';
import {permissionSet} from './access.ts';
import type {WorkspaceDefinition,WorkspaceRow} from '../../pc/workspace-types.ts';
import {workspaceByCode} from '../../pc/workspaces.ts';

export async function loadWorkspace(menu:WorkspaceDefinition,event:Pick<RequestEvent,'cookies'|'url'|'fetch'>,date:string){
  const staff=authenticatedStaff(event.cookies);
  if(!staff)redirect(303,'/');
  const calendar=menu.code==='6-4';
  const period=defaultPeriod(menu.code,date);
  const unit=calendar?(event.url.searchParams.get('unit')??'').trim():'';
  const from=calendar?period.from:(event.url.searchParams.get('from')??period.from);
  const to=calendar?period.to:(event.url.searchParams.get('to')??period.to);
  const name=event.url.searchParams.get('name')??'';
  const response=await event.fetch('/api/pc-workspaces/'+menu.code+'/records?'+new URLSearchParams({from,to,name}));
  const result=await response.json();
  if(!response.ok)error(response.status,result.error?.message??'기록을 조회할 수 없습니다.');
  const writable=!!menu.fields?.length && permissionSet(staff.id).has('pc.'+menu.permissionGroup+'.write');
  let subjects:{id:string;label:string}[]=[];
  if(writable && menu.subject!=='facility'){
    const sql=menu.subject==='staff'?'SELECT google_sub id,email label FROM staff ORDER BY email':
      "SELECT CAST(id AS TEXT) id,name || ' · ' || birth_date || ' · ' || id label FROM resident ORDER BY name,id";
    subjects=db().prepare(sql).all().map(r=>({id:String(r.id),label:String(r.label)}));
  }
  const minimum=menu.code==='8-5'?(event.url.searchParams.get('minimum')??''):'';
  let candidates:ReturnType<typeof caseCandidates>|null=null;
  if(minimum){
    const report=await event.fetch('/api/case-candidates?'+new URLSearchParams({from,to,minimum}));
    if(!report.ok)error(report.status,(await report.json()).error.message);
    candidates=await report.json();
  }
  const rows:WorkspaceRow[]=result.rows;
  const coverage=result.coverage as AnnualCheck[]|undefined;
  return {menu,from,to,writable,subjects,unit,minimum,candidates,coverage,rows:unit?rows.filter(row=>row.values.unit===unit):rows};
}

export async function saveWorkspace({request,cookies,params,fetch,url}:RequestEvent){
  if(!authenticatedStaff(cookies))redirect(303,'/');
  const menu=workspaceByCode.get(params.menu??'');
  if(!menu?.fields?.length)error(405);
  const form=await request.formData();
  const values:Record<string,string|number>={};
  for(const field of menu.fields){
    const raw=String(form.get('field.'+field.key)??'').trim();
    if(raw)values[field.key]=field.type==='number'?Number(raw):raw;
  }
  const date=String(form.get('date')??'');
  const response=await fetch('/api/pc-workspaces/'+menu.code+'/records',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({date,performer:form.get('performer')||undefined,proxyReason:form.get('proxyReason')||undefined,subjectId:form.get('subjectId')??undefined,values,requestId:form.get('requestId')})});
  const result=await response.json();
  if(!response.ok)return fail(response.status,{message:result.error?.message??'저장할 수 없습니다.',draft:{date,values,subjectId:String(form.get('subjectId')??'')}});
  const query=new URLSearchParams({date});
  for(const key of ['from','to','name']){
    const filter=form.get('filter.'+key);
    if(typeof filter==='string' && filter)query.set(key,filter);
  }
  if(menu.code==='6-4' && values.unit)query.set('unit',String(values.unit));
  redirect(303,url.pathname+'?'+query);
}
