import {importColumns,importEntity} from '#lib/pc/import-types.ts';
import {randomUUID} from 'node:crypto';
import {error,fail,redirect} from '@sveltejs/kit';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import {permissionSet} from '#lib/server/pc/access.ts';
import type {getImport} from '#lib/server/pc/imports.ts';
import type {Actions,PageServerLoad} from './$types';

export const load:PageServerLoad=async({cookies,fetch,url,setHeaders})=>{
  const staff=authenticatedStaff(cookies);
  if(!staff)redirect(303,'/');
  setHeaders({'cache-control':'no-store'});
  const grants=permissionSet(staff.id);
  if(!grants.has('pc.migration.read'))error(403,'자료 이전 조회 권한이 필요합니다.');
  const batchId=url.searchParams.get('batch');
  let batch:ReturnType<typeof getImport>|null=null;
  if(batchId){
    if(!/^[1-9]\d*$/.test(batchId))error(400,'배치 번호를 확인해 주세요.');
    const response=await fetch('/api/resident-imports/'+batchId);
    if(!response.ok)error(response.status,(await response.json()).error.message);
    batch=await response.json();
  }
  return {batch,requestId:randomUUID(),writable:grants.has('pc.migration.write')};
};

export const actions:Actions={
  preview:async({fetch,request,cookies})=>{
    if(!authenticatedStaff(cookies))redirect(303,'/');
    const form=await request.formData();
    let entity;
    try{entity=importEntity(form.get('entity'));}catch{return fail(400,{message:'자료 종류를 확인해 주세요.'});}
    const file=form.get('file');
    if(!(file instanceof File)||!file.size||file.size>1_000_000)return fail(400,{message:'1MB 이내의 UTF-8 TSV 파일을 선택해 주세요.'});
    const lines=(await file.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n+$/,'').split('\n');
    const columns=lines.shift()?.split('\t').map(k=>k.trim())??[];
    if(!importColumns[entity].every(k=>columns.includes(k)) || columns.some(k=>![...importColumns[entity],'targetId'].includes(k)) || columns.length!==new Set(columns).size)
      return fail(400,{message:'머리행은 '+importColumns[entity].join(', ')+'와 선택 열 targetId를 탭으로 구분해 주세요.'});
    const rows=lines.map(line=>{
      const cells=line.split('\t');
      const fields:Record<string,string|number>={};
      if(cells.length!==columns.length)fields.columnMismatch='열 수 오류';
      columns.forEach((key,i)=>{
        const value=(cells[i]??'').trim();
        if(key!=='targetId')fields[key]=value;
        else if(value)fields[key]=entity==='resident' && /^\d+$/.test(value)?Number(value):value;
      });
      return fields;
    });
    const res=await fetch('/api/resident-imports',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
      rows,entity,source:form.get('source'),requestId:form.get('requestId')
    })});
    const answer=await res.json();
    if(!res.ok)return fail(res.status,{message:answer.error.message});
    redirect(303,'/pc/imports?batch='+answer.batchId);
  },
  confirm:async({fetch,request,cookies})=>{
    if(!authenticatedStaff(cookies))redirect(303,'/');
    const form=await request.formData();
    const id=String(form.get('batchId'));
    if(!/^[1-9]\d*$/.test(id))return fail(400,{message:'배치 번호를 확인해 주세요.'});
    const res=await fetch('/api/resident-imports/'+id+'/confirm',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({requestId:form.get('requestId')})});
    const answer=await res.json();
    if(!res.ok)return fail(res.status,{message:answer.error.message});
    redirect(303,'/pc/imports?batch='+id);
  }
};
