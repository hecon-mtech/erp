import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { authenticatedStaff } from './staff-session.ts';

export async function savePcEntry({request, cookies, params, fetch, url}: RequestEvent) {
  if (!authenticatedStaff(cookies)) redirect(303,'/');
  const form = await request.formData();
  const value = (key:string) => String(form.get(key) ?? '').trim();
  const fields: Record<string,unknown> = {requestId:value('requestId')};
  const query = new URLSearchParams();
  let path: string;
  switch (params.menu ?? '1-1') {
    case '1-1':
      path='/api/residents';
      fields.name=value('name');
      fields.birthDate=value('birthDate');
      query.set('name',value('name'));
      break;
    case '1-4':
      path='/api/consultations';
      fields.residentId=Number(value('residentId'));
      fields.occurredAt=value('time')+':00+09:00';
      fields.participant=value('participant');
      fields.summary=value('summary');
      if(value('followUp')) fields.followUp=value('followUp');
      query.set('date',value('time').slice(0,10));
      break;
    case '2-1-1': {
      const target = /^(\d+):(\d+)$/.exec(value('plan'));
      if(!target) return fail(400,{message:'입소 건과 식사 계획을 선택해 주세요.'});
      path='/api/admissions/'+target[1]+'/meals';
      fields.planItemId=Number(target[2]);
      fields.meal=value('meal');
      fields.occurredAt=value('date')+'T'+value('time')+':00+09:00';
      fields.status=value('status');
      if(fields.status==='provided'){
        fields.actualDiet=value('actualDiet');
        fields.actualHelp=value('actualHelp');
        fields.intake=value('intake');
      }else fields.reason=value('reason');
      for(const key of ['observation','actionTaken','performer','proxyReason']) if(value(key)) fields[key]=value(key);
      for(const key of ['name','date','meal']) query.set(key,value(key));
      break;
    }
    default: error(404);
  }
  const response=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(fields)});
  if(!response.ok) return fail(response.status,{message:(await response.json()).error.message});
  redirect(303,url.pathname+'?'+query);
}
