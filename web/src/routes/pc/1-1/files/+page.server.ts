import {randomUUID} from 'node:crypto';
import {error,fail,redirect,type RequestEvent} from '@sveltejs/kit';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import {fileFields,type FileKind,type FileStage} from '#lib/pc/admission-files.ts';
import type {Actions,PageServerLoad} from './$types';

type Row={id:number;kind:FileKind;metadata:Record<string,string>;admissionId:number|null;planVersionId:number|null;predecessorId:number|null;
  revision:number;stage:FileStage;occurredOn:string;evidence:string;note:string|null;actor:string};
type Resident={residentId:number;name:string;birthDate:string};
function requireLogin(event:RequestEvent){if(!authenticatedStaff(event.cookies))redirect(303,'/');}
function id(val:unknown){if(!/^[1-9]\d*$/.test(String(val))||!Number.isSafeInteger(Number(val)))error(400,'번호를 확인해 주세요.');return Number(val);}
async function read<T>(event:RequestEvent,path:string):Promise<T>{
  const res=await event.fetch(path); const data=await res.json();if(!res.ok)error(res.status,data.error.message);return data;
}
export const load:PageServerLoad=async(event)=>{
  requireLogin(event);event.setHeaders({'cache-control':'no-store'});
  const query=event.url.searchParams;
  const residents=(await read<{residents:Resident[]}>(event,'/api/residents')).residents;
  const residentId=query.has('residentId')?id(query.get('residentId')):null;
  const selected=query.get('kind')??'eligibility';
  if(!Object.hasOwn(fileFields,selected))error(400,'문서 종류를 확인해 주세요.');
  const kind=selected as FileKind;
  const rows=residentId?(await read<{rows:Row[]}>(event,'/api/residents/'+residentId+'/files')).rows:[];
  const latest=rows.filter((row,i)=>!rows.slice(0,i).some(prev=>prev.id===row.id));
  const file=query.has('fileId')?latest.find(r=>r.id===id(query.get('fileId'))):null;
  if(query.has('fileId')&&!file)error(404,'선택한 수급자의 문서가 아닙니다.');
  const history=residentId?await read<{stays:{admissionId:number;admittedAt:number}[]}>(event,'/api/residents/'+residentId+'/history'):null;
  return {residents,residentId,kind,rows,latest,file,stays:history?.stays??[],requestId:randomUUID(),
    date:new Date(Date.now()+9*3600000).toISOString().slice(0,10)};
};
export const actions:Actions={
  default:async(event)=>{
    requireLogin(event);
    const f=await event.request.formData();
    const residentId=id(f.get('residentId'));
    const fields:Record<string,unknown>={requestId:f.get('requestId'),occurredOn:f.get('occurredOn'),evidence:f.get('evidence')};
    if(f.get('note'))fields.note=f.get('note');
    let path='/api/residents/'+residentId+'/files';
    if(f.get('action')==='start'){
      const kind=String(f.get('kind')) as FileKind;
      if(!Object.hasOwn(fileFields,kind))error(400);
      fields.kind=kind;
      fields.metadata=Object.fromEntries(fileFields[kind].filter(field=>f.get(field.key)).map(field=>[field.key,f.get(field.key)]));
      for(const key of ['admissionId','planVersionId','predecessorId'])if(f.get(key))fields[key]=id(f.get(key));
    }else if(f.get('action')==='advance'){
      const fileId=id(f.get('fileId'));
      const {rows}=await read<{rows:Row[]}>(event,path);
      if(!rows.some(r=>r.id===fileId))return fail(400,{message:'선택한 수급자의 문서를 확인해 주세요.'});
      path='/api/admission-files/'+fileId+'/events';fields.stage=f.get('stage');fields.expectedRevision=id(f.get('revision'));
    }else error(400);
    const res=await event.fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(fields)});
    const body=await res.json();
    if(!res.ok)return fail(res.status,{message:body.error?.message??'저장할 수 없습니다.'});
    redirect(303,event.url.pathname+'?'+new URLSearchParams({residentId:String(residentId),fileId:String(body.fileId),kind:String(f.get('kind'))}));
  }
};
