import {error,fail,redirect} from '@sveltejs/kit';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import type {facilityDashboard} from '#lib/server/pc/dashboard.ts';
import {randomUUID} from 'node:crypto';
import {permissionSet} from '#lib/server/pc/access.ts';
import {db} from '#lib/server/db.ts';
import type {PageServerLoad,Actions} from './$types';

export const load:PageServerLoad=async({cookies,url,fetch,setHeaders})=>{
  const staff=authenticatedStaff(cookies);
  if(!staff) redirect(303,'/');
  setHeaders({'cache-control':'no-store'});
  const date=url.searchParams.get('date')??new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const time=url.searchParams.get('time')??'';
  const room=url.searchParams.get('room')??'';
  const args=new URLSearchParams({date,room});
  if(time) args.set('at', date+'T'+time+':00+09:00');
  const response=await fetch('/api/facility-dashboard?'+args);
  const result=await response.json();
  if(!response.ok) error(response.status,result.error?.message??'대시보드를 조회하지 못했습니다.');
  const canSchedule=permissionSet(staff.id).has('admission.write');
  const residents=canSchedule?db().prepare('SELECT id,name,birth_date FROM resident ORDER BY name,id').all()
    .map(r=>({id:Number(r.id),label:r.name+' · '+r.birth_date+' · '+r.id})):[];
  return {dashboard:result as ReturnType<typeof facilityDashboard>,time,room,canSchedule,residents,requestId:randomUUID()};
};

export const actions:Actions={
  schedule:async({request,cookies,fetch})=>{
    if(!authenticatedStaff(cookies)) redirect(303,'/');
    const form=await request.formData();
    const action=form.get('action');
    const body={residentId:Number(form.get('residentId')),scheduledOn:form.get('scheduledOn'),kind:form.get('kind'),
      action,scheduleId:action==='cancel'?Number(form.get('scheduleId')):undefined,reason:form.get('reason')||undefined,requestId:form.get('requestId')};
    const response=await fetch('/api/admission-schedule',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    if(!response.ok)return fail(response.status,{message:(await response.json()).error.message});
    redirect(303,'/pc/dashboard?'+new URLSearchParams({date:String(body.scheduledOn)}));
  }
};
