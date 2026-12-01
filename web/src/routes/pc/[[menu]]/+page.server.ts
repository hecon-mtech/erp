import {permissionSet,permittedMenus} from '#lib/server/pc/access.ts';
import {mealStaff} from '#lib/server/pc/meal-staff.ts';
import {workspaceByCode} from '#lib/pc/workspaces.ts';
import {loadWorkspace,saveWorkspace} from '#lib/server/pc/page.ts';
import {savePcEntry} from '#lib/server/pc-entries.ts';
import {error,fail,redirect} from '@sveltejs/kit';
import {randomUUID} from 'node:crypto';
import type {Actions, PageServerLoad} from './$types';
import catalog from '#lib/pc/menu.json';
import {categoryLabels,intakeLabels,screens,statusLabels} from '#lib/pc/reports.ts';
import {authenticatedStaff} from '#lib/server/staff-session.ts';

type Report={columns:string[];rows:string[][];links?:(string|null)[][]};
type Resident={residentId:number;name:string;birthDate:string;status:string;grade:string|null;roomName:string|null};
type Entry={status:string;date:string|null;source:string|null};
export const load:PageServerLoad=async({cookies,params,url,fetch,setHeaders})=>{
  const staff=authenticatedStaff(cookies);
  if(!staff)redirect(303,'/');
  const grants=permissionSet(staff.id);
  const allowed=permittedMenus(grants).map(menu=>menu.code);
  if(grants.has('care.read'))allowed.push(...Object.keys(screens).filter(code=>code!=='1-4'||grants.has('consultation.read')));
  if(!params.menu && !allowed.includes('1-1') && allowed.length)redirect(303,'/pc/'+allowed[0]);
  const permissions={canRegister:grants.has('admission.write'),canConsult:grants.has('consultation.write'),
    canRecordMeal:grants.has('meal.write'),canDepart:grants.has('outing.write'),dashboard:grants.has('pc.family.read')&&grants.has('care.read')};
  setHeaders({'cache-control':'no-store'});
  const code=params.menu??'1-1';
  const menu=catalog.flatMap(section=>section.menus).find(item=>item.code===code);
  if(!menu)error(404,'등록되지 않은 메뉴입니다.');
  const screen=screens[code];
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const date=url.searchParams.get('date')??today;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)error(400,'조회 날짜를 확인해 주세요.');
  const name=(url.searchParams.get('name')??'').trim();
  const serving=url.searchParams.get('meal')??'lunch';
  const match=(value:string)=>!name||value.replace(/\s/g,'').includes(name.replace(/\s/g,''));
  async function read(path:string,options?:RequestInit){
    const response=await fetch(path,options);
    const data=await response.json();
    if(!response.ok)error(response.status,data.error?.message??'조회하지 못했습니다.');
    return data;
  }
  let report:Report={columns:[],rows:[]};
  if(screen==='roster'||screen==='census'){
    const at=date===today?new Date().toISOString().replace(/\.\d{3}Z$/,'Z'):date+'T23:59:59+09:00';
    const data=await read('/api/residents?'+new URLSearchParams({at}));
    const residents:Resident[]=data.residents.filter((r:Resident)=>match(r.name));
    if(screen==='roster')report={columns:['수급자 번호','이름','생년월일','입소 상태','인정등급','생활실'],
      links:residents.map(r=>[null,'/pc/1-1/files?residentId='+r.residentId]),
      rows:residents.map(r=>[String(r.residentId),r.name,r.birthDate,statusLabels[r.status],r.grade??'—',r.roomName??'—'])};
    else report={columns:['상태','인원'],rows:['admitted','discharged','not_admitted'].map(status=>[statusLabels[status],String(residents.filter(r=>r.status===status).length)])};
  }
  if(screen==='assessments'||screen==='pressure'){
    const data=await read('/api/assessment-status?'+new URLSearchParams({year:date.slice(0,4),half:Number(date.slice(5,7))<=6?'1':'2'}));
    const categories=screen==='pressure'?['pressure_injury']:Object.keys(categoryLabels);
    type Row={name:string;residentId:number;admissionId:number;items:Record<string,Entry>};
    const rows:Row[]=data.rows.filter((r:Row)=>match(r.name));
    report={columns:['이름','입소 건',...categories.map(c=>categoryLabels[c])],
      rows:rows.map(r=>[r.name,String(r.admissionId),...categories.map(c=>
        [statusLabels[r.items[c].status]??r.items[c].status,r.items[c].date].filter(Boolean).join(' · '))]),
      links:rows.map(r=>[null,null,...categories.map(c=>{
        const entry=r.items[c],q=new URLSearchParams({admissionId:String(r.admissionId),date:entry.date??date});
        const recordId=entry.source?.match(/\/(\d+)$/)?.[1];
        if(c==='explanation')return entry.source??'/pc/1-1/files?'+new URLSearchParams({residentId:String(r.residentId),kind:'plan_explanation'});
        if(c==='plan'){q.set('mode','plan');if(recordId)q.set('planId',recordId);}
        else if(recordId)q.set('assessmentId',recordId);
        return '/pc/1-3/edit?'+q;
      })])};

  }
  let stays:{id:number;label:string}[]=[];
  let outside:{id:number;label:string}[]=[];
  if(screen==='outing-entry'||screen==='outings'){
    const records=await read('/api/outings?'+new URLSearchParams({date}));
    type Outing={outingId:number;admissionId:number;name:string;kind:string;departedAt:number;returnedAt:number|null};
    const rows:Outing[]=records.rows.filter((r:Outing)=>match(r.name));
    const format=(time:number)=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short'}).format(time*1000);
    report={columns:['번호','수급자','입소 건','구분','출발','복귀'],rows:rows.map(r=>[
      String(r.outingId),r.name,String(r.admissionId),r.kind==='outing'?'외출':'외박',format(r.departedAt),r.returnedAt===null?'복귀 전':format(r.returnedAt)])};
    if(screen==='outing-entry'){
      const data=await read('/api/residents?'+new URLSearchParams({at:date+'T23:59:59+09:00'}));
      stays=data.residents.filter((r:Resident)=>r.status==='admitted'&&match(r.name)).map(
        (r:Resident&{admissionId:number})=>({id:r.admissionId,label:r.name+' · '+r.birthDate+' · 입소 '+r.admissionId}));
      outside=rows.filter(r=>r.returnedAt===null).map(r=>({id:r.outingId,label:r.name+' · '+format(r.departedAt)}));
    }
  }
  if(screen==='monthly'){
    const data=await read('/api/admission-statistics?'+new URLSearchParams({year:date.slice(0,4)}));
    report={columns:['월','입소 건수','퇴소 건수','월말 재원 인원'],rows:data.rows.map(
      (r:{month:number;admissions:number;discharges:number;monthEndResidents:number})=>
        [r.month+'월',String(r.admissions),String(r.discharges),String(r.monthEndResidents)])};
  }
  if(screen==='forms'){
    const data=await read('/api/assessment-templates');
    report={columns:['양식 번호','평가 양식','버전'],rows:data.map((r:{id:number;title:string;version:number})=>[String(r.id),r.title,String(r.version)])};
  }
  const plans:{id:string;label:string}[]=[];
  if(screen==='consultations'){
    const records=await read('/api/consultations?'+new URLSearchParams({date}));
    const roster=await read('/api/residents');
    stays=roster.residents.filter((r:Resident)=>match(r.name)).map((r:Resident)=>({id:r.residentId,label:r.name+' · '+r.birthDate+' · '+r.residentId}));
    type Consultation={name:string;participant:string;occurredAt:number;summary:string;followUp:string|null;recorder:string};
    report={columns:['수급자','대상','상담 시각','상담 내용','후속 조치','작성 직원'],rows:records.rows.filter((r:Consultation)=>match(r.name)).map((r:Consultation)=>[
      r.name,r.participant==='guardian'?'보호자':'본인',new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',timeStyle:'short'}).format(r.occurredAt*1000),r.summary,r.followUp??'—',r.recorder])};
  }
  if(screen==='meal'&&name){
    const data=await read('/api/meal-comparison?'+new URLSearchParams({name,date,meal:serving}));
    if(data.people.length===1){
      report={columns:['입소 건','구분','시각','식사 형태','도움','섭취량','사유','관찰 사항','조치','기록 이력'],rows:[],links:[]};
      for(const stay of data.stays){
        for(const p of stay.plans)plans.push({id:stay.admissionId+':'+p.id,label:'입소 '+stay.admissionId+' · '+p.scheduled_time+' · '+(p.planned_diet??'식사')+' · 계획 '+p.id});
        for(const p of stay.plans)report.rows.push([String(stay.admissionId),'유효 계획',p.scheduled_time,p.planned_diet??'—',p.assistance_level,'—','—','—','—','—']);
        for(const p of stay.plans)report.links?.push([]);
        for(const r of stay.records)report.rows.push([String(stay.admissionId),({provided:'제공',not_provided:'미제공',not_applicable:'대상 아님'} as Record<string,string>)[r.status],new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(r.occurredAt*1000),r.actualDiet??'—',r.actualHelp??'—',intakeLabels[r.intake]??'—',r.reason??'—',r.observation??'—',r.actionTaken??'—',r.id+'번 · '+r.revision+'차']);
        for(const r of stay.records)report.links?.push([...Array(9).fill(null),'/pc/2-1-1/corrections?mealId='+r.id]);
      }
    }else report={columns:['이름','생년월일','수급자 번호'],rows:data.people.map((p:{name:string;birthDate:string;id:number})=>[p.name,p.birthDate,String(p.id)])};
  }
  const definition=workspaceByCode.get(code);
  const workspace=definition?await loadWorkspace(definition,{cookies,url,fetch},date):null;
  return {mealStaff:screen==='meal'?mealStaff(staff.id):null,menu,screen,date,name,serving,report,stays,outside,plans,workspace,allowed,permissions,requestId:randomUUID()};
};

export const actions:Actions={
  save:savePcEntry,
  record:saveWorkspace,
  outing:async({request,params,fetch,cookies,url})=>{
    if(!authenticatedStaff(cookies))redirect(303,'/');
    if(params.menu!=='1-5')error(404);
    const form=await request.formData();
    const isReturn=form.get('action')==='return';
    const target=String(form.get('target')??'');
    const time=String(form.get('time')??'');
    if(!/^[1-9]\d*$/.test(target)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time))
      return fail(400,{message:'대상과 일시를 확인해 주세요.'});
    const at=time+':00+09:00';
    const fields=isReturn?{returnedAt:at}:{departedAt:at,admissionId:Number(target),kind:form.get('kind')};
    const response=await fetch(isReturn?'/api/outings/'+target+'/return':'/api/outings',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({...fields,requestId:form.get('requestId')})
    });
    if(!response.ok)return fail(response.status,{message:(await response.json()).error.message});
    redirect(303,url.pathname+'?date='+time.slice(0,10));
  }
};
