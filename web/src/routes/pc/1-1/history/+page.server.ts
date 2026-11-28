import {randomUUID} from 'node:crypto';
import {error,fail,redirect,type RequestEvent} from '@sveltejs/kit';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import type {Actions,PageServerLoad} from './$types';

type Resident={residentId:number;name:string;birthDate:string;status:string;grade:string|null;roomName:string|null};
type History={resident:{id:number;name:string;birthDate:string};
  stays:{admissionId:number;admittedAt:number;dischargedAt:number|null}[];
  rooms:{admissionId:number;effectiveAt:number;roomName:string}[];
  grades:{effectiveOn:string;validUntil:string;grade:string}[]};
function requireLogin(event:RequestEvent){if(!authenticatedStaff(event.cookies))redirect(303,'/');}
async function read<T>(event:RequestEvent,path:string):Promise<T>{
  const result=await event.fetch(path);
  const data=await result.json();
  if(!result.ok)error(result.status,data.error?.message??'조회할 수 없습니다.');
  return data;
}
function numberId(raw:unknown){
  if(!/^[1-9]\d*$/.test(String(raw))||!Number.isSafeInteger(Number(raw)))error(400,'대상 번호를 확인해 주세요.');
  return Number(raw);
}
export const load:PageServerLoad=async(event)=>{
  requireLogin(event);
  event.setHeaders({'cache-control':'no-store'});
  const search=event.url.searchParams;
  const at=search.get('at')??new Date(Date.now()+9*3600000).toISOString().slice(0,16);
  const roster=await read<{residents:Resident[]}>(event,'/api/residents?'+new URLSearchParams({at:at+':00+09:00'}));
  const selected=search.get('residentId');
  const history=selected?await read<History>(event,'/api/residents/'+numberId(selected)+'/history'):null;
  return {roster:roster.residents,history,at,requestId:randomUUID()};
};
export const actions:Actions={
  default:async(event)=>{
    requireLogin(event);
    const f=await event.request.formData();
    const residentId=numberId(f.get('residentId'));
    const fields:Record<string,unknown>={requestId:f.get('requestId')};
    let path='/api/residents/'+residentId;
    const action=f.get('action');
    if(action==='admit'){
      path+='/admissions';
      fields.admittedAt=f.get('time')+':00+09:00';
    }else if(action==='grade'){
      path+='/recognitions';
      for(const key of ['effectiveOn','validUntil','grade'])fields[key]=f.get(key);
    }else if(action==='room'||action==='discharge'){
      const stay=numberId(f.get('admissionId'));
      const history=await read<History>(event,path+'/history');
      if(!history.stays.some(s=>s.admissionId===stay))return fail(400,{message:'선택한 수급자의 입소 건을 확인해 주세요.'});
      path='/api/admissions/'+stay;
      if(action==='room'){
        path+='/rooms';fields.roomName=f.get('roomName');fields.effectiveAt=f.get('time')+':00+09:00';
      }else{
        path+='/discharge';fields.dischargedAt=f.get('time')+':00+09:00';
      }
    }else error(400);
    const res=await event.fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(fields)});
    if(!res.ok)return fail(res.status,{message:(await res.json()).error?.message??'저장할 수 없습니다.'});
    redirect(303,event.url.pathname+'?'+new URLSearchParams({residentId:String(residentId),at:String(f.get('at'))}));
  }
};
