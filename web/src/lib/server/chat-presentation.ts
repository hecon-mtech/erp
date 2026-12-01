// Chat summaries use the authorized business result. The model does not receive facility records.
import type { facilityDashboard } from './pc/dashboard.ts';
import { workspaceTable } from './workspace-chat.ts';

import type {ReportSection,ReportTable as Table} from '../chat/report-types.ts';
import {reportSections} from './chat-report.ts';
type Presentation = {message:string;table?:Table;sections:ReportSection[]};

function dashboard(result:ReturnType<typeof facilityDashboard>):Presentation {
  const {date,at,room,counts:c}=result;
  const time=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(at*1000);
  const location=room?' · '+room:' · 전체 생활실';
  return {
    message:`${date} ${time}${location} 기준 재원 수급자는 ${c.residents}명입니다. 이 중 ${c.away}명이 외출·외박 중이며, 시설 안에는 ${c.residents-c.away}명이 있습니다. 현재 방문 중인 인원은 ${c.visitingNow}명입니다.`,
    sections:[...reportSections(result.stays,'입소·퇴소·재원 내역'),...reportSections(result.schedule,'입퇴소 예정 내역'),...reportSections(result.visits,'면회 예약·방문 내역')],
    table:{columns:['구분','기준 시각까지의 현황'],rows:[
      ['입소·퇴소',`입소 ${c.admissions}건 · 퇴소 ${c.discharges}건`],
      ['기준일 예정',`입소 예정 ${c.plannedAdmissions}건 · 퇴소 예정 ${c.plannedDischarges}건`],
      ['면회',`유효 예약 ${c.bookings}건 · 실제 방문 ${c.visits}건 (${c.visitors}명)`]
    ]}
  };
}

export function presentCommand(operation:string,description:string,method:string,result:any,args:Record<string,unknown>,menuTitle?:string):Presentation {
  if(operation==='evidence.captureQr')return {message:result.name+' 증빙 촬영 QR',sections:[]};
  if(operation==='evidence.photos')return {message:result.name+' 등록 증빙',sections:[]};
  if(operation==='evidence.profile')return {message:result.name+' 프로필',sections:[]};
  if(operation==='facility.dashboard')return dashboard(result);
  const sections=reportSections(result,'업무 상세',typeof args.menu==='string'?args.menu:undefined);
  if(operation==='admit'){
    const start=Date.parse(String(args.admittedAt));
    const localTime=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'long',timeStyle:'medium'}).format(start);
    const timing=start>Date.now()?' 지정한 시각 전에는 현재 재원 인원에 포함되지 않습니다.':'';
    return {sections,message:`수급자 ${args.residentId}번의 입소를 저장했습니다. 입소 건 번호는 ${result.admissionId}번입니다. 입소 적용 시각은 ${localTime}입니다.${timing}`};
  }
  if(operation==='admissions.get')return {sections,message:`입소 건 ${result.admissionId}번은 ${result.name} 어르신(수급자 ${result.residentId}번)의 기록입니다. 조회 기준 상태는 ‘${result.status}’입니다.`};
  if(operation==='register')return {sections,message:`${args.name} 수급자를 등록했습니다. 수급자 번호는 ${result.residentId}입니다.`};
  if(operation==='workspace.record')return {sections,message:`${menuTitle??'업무 기록'}에 저장했습니다. 원기록 번호는 ${result.id}입니다.`};
  const table=workspaceTable(operation,result);
  if(table)return {sections,message:(menuTitle??'사용 가능한 PC 메뉴')+' · '+table.rows.length+'건',table};
  const items=Array.isArray(result)?result:Array.isArray(result?.rows)?result.rows:null;
  const message=items?`${description} · ${items.length}건`:description+(method==='GET'?' 조회 결과입니다.':' 내용을 저장했습니다.');
  return {message,sections};
}
