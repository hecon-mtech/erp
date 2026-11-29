import { fieldLabels } from './chat-fields.ts';
import { workspaceByCode } from '../pc/workspaces.ts';
import type { ReportSection } from '../chat/report-types.ts';

const titles:Record<string,string>={
  resident:'수급자 기본 정보',rooms:'생활실 이력',grades:'인정등급 이력',id:'번호',code:'코드',recordId:'원기록 번호',subjectName:'대상자',room:'생활실',stays:'입소·퇴소·재원 내역',
  schedule:'입퇴소 예정 내역',visits:'면회 예약·방문 내역',counts:'인원 집계',away:'외출·외박 중',
  bookingId:'예약 번호',bookingDate:'예약일',place:'장소',slot:'방문 회차',visitors:'방문 인원',
  walkIn:'예약 없는 방문',checkedInAt:'방문 시작',checkedOutAt:'방문 종료',coverage:'작성 현황',
  recorder:'입력 직원',performer:'수행 직원',revision:'수정 차수',version:'버전',menus:'업무 메뉴',
  fields:'입력 항목',required:'필수',writable:'작성 가능',rows:'기록',records:'실제 기록',
  plans:'계획',history:'변경 이력',previous:'변경 전',latest:'최신 기록',value:'내용',label:'표시 이름',
  plannedDiet:'계획 식사 형태',plannedHelp:'계획 도움',actualDiet:'실제 식사 형태',actualHelp:'실제 도움',
  intake:'섭취량',observation:'관찰 내용',actionTaken:'조치',recordedAt:'입력 시각',planItemId:'계획 항목 번호',
  assistanceLevel:'도움 수준',scheduledTime:'예정 시각',snapshot:'확정 당시 기록',days:'일별 기록',events:'업무 기록',
  firstName:'이름',at:'기준 시각',eaters:'섭취 확인 대상',birthDate:'생년월일',answers:'평가 응답',
  candidates:'후보',options:'선택지',key:'항목 코드',date:'일자'
};
const enums:Record<string,string>={admission:'입소',discharge:'퇴소',admitted:'입소 중',discharged:'퇴소',not_admitted:'미입소',
  provided:'제공',not_provided:'미제공',not_applicable:'대상 아님',draft:'초안',confirmed:'확정',complete:'완료',
  breakfast:'아침',lunch:'점심',dinner:'저녁',snack:'간식',half:'절반',full:'전량',unknown:'미확인'};
const dateTime=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const complex=(v:unknown)=>Array.isArray(v)||record(v);
const camel=(key:string)=>key.replace(/_([a-z])/g,(_,c:string)=>c.toUpperCase());

function display(key:string,value:unknown):string|number {
  if(value==null)return '미기재';
  if(typeof value==='boolean')return value?'예':'아니요';
  const field=camel(key);
  if(typeof value==='number')return field==='at'||field.endsWith('At')?dateTime.format(value*1000):value;
  const text=String(value);
  return ['status','kind','meal','intake'].includes(field)?enums[text]??text:text||'빈 문자열';
}

// Keep nested records associated with their parent; never discard unrecognised fields.
export function reportSections(value:unknown,title='업무 상세',menu?:string):ReportSection[]{
  const sections:ReportSection[]=[];
  function visit(data:unknown,heading:string,menuCode?:string){
    const def=workspaceByCode.get(menuCode??'');
    const label=(key:string)=>def?.fields?.find(f=>f.key===key)?.label??titles[camel(key)]??fieldLabels[camel(key)]??key;
    if(Array.isArray(data)){
      if(data.length && data.every(record)){
        const keys=[...new Set(data.flatMap(row=>Object.keys(row)))].filter(k=>data.some(row=>k in row&&!complex(row[k])));
        sections.push({title:heading,table:{columns:['순번',...keys.map(label)],rows:data.map((row,i)=>[i+1,...keys.map(k=>
          !(k in row)?'—':complex(row[k])?'아래 상세 참조':display(k,row[k]))])}});
        data.forEach((row,i)=>{
          const code=typeof row.code==='string'?row.code:menuCode;
          for(const [key,v] of Object.entries(row))if(complex(v))visit(v,heading+' · '+(i+1)+'번 · '+label(key),code);
        });
      }else if(!data.some(complex)){
        sections.push({title:heading,table:{columns:['순번','내용'],rows:data.map((v,i)=>[i+1,display('',v)])}});
      }else data.forEach((v,i)=>visit(v,heading+' · '+(i+1)+'번',menuCode));
    }else if(record(data)){
      const rows=Object.entries(data).filter(([,v])=>!complex(v)).map(([k,v])=>[label(k),display(k,v)]);
      if(rows.length||!Object.keys(data).length)sections.push({title:heading,table:{columns:['항목','내용'],rows}});
      for(const [key,v] of Object.entries(data))if(complex(v))visit(v,heading==='업무 상세'?label(key):heading+' · '+label(key),menuCode);
    }else sections.push({title:heading,table:{columns:['내용'],rows:[[display('',data)]]}});
  }
  visit(value,title,menu);
  return sections;
}
