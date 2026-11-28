import {workspaceByCode,menuTitles,correctableMenus} from '../pc/workspaces.ts';
import type {WorkspaceDefinition} from '../pc/workspace-types.ts';
import {CareError} from './care/input.ts';
import {db} from './db.ts';
import type {Command} from './chat-catalog.ts';

export function permittedOperation(op:{operation:string;permission:string},grants:Set<string>){
  if(!grants.has(op.permission))return false;
  if(op.operation==='facility.dashboard' && !grants.has('care.read'))return false;
  if(op.operation==='family.shareIssue' && !grants.has('month_review.write'))return false;
  if(op.operation.startsWith('review.') && (!grants.has('care.read')||!grants.has('pc.care.read')))return false;
  return true;
}
export {permittedMenus} from './pc/access.ts';
import {permittedMenus} from './pc/access.ts';
export type MenuAccess=ReturnType<typeof permittedMenus>;
export function allowedWorkspaceMenu(access:MenuAccess,operation:string,menu:unknown){
  return access.find(m=>m.code===menu && (!['workspace.record','workspace.correct'].includes(operation) || m.writable)
    && (!['workspace.correct','workspace.corrections'].includes(operation) || correctableMenus.has(m.code)));
}

export const workspaceLabels:Record<string,string>={menu:'업무 메뉴',date:'업무 일자',from:'조회 시작일',to:'조회 종료일',subjectId:'대상',recordId:'원기록 번호',
  expectedRevision:'현재 수정 차수',reason:'정정 사유',performer:'실제 수행자',proxyReason:'대리 입력 사유',name:'대상 이름',values:'업무 항목'};

export function fieldToolSchema(menu:WorkspaceDefinition){
  return Object.fromEntries((menu.fields??[]).map(f=>[f.key,{
    type:f.type==='number'?'number':'string',description:f.label, ...(f.options?{enum:f.options}:{}),
  }]));
}
type Fields=Record<string,unknown>;
const isObject=(v:unknown):v is Fields=>!!v && typeof v==='object' && !Array.isArray(v);
export function workspaceReview(command:Command,access:MenuAccess){
  const {operation,arguments:fields}=command;
  if(!operation.startsWith('workspace.') || operation==='workspace.schema')return;
  const missing:string[]=[],hints:string[]=[];
  function ask(key:string,label:string){missing.push(key);hints.push(label);}
  if(fields.menu==null)return {missing:['menu'],message:'어떤 업무 메뉴를 사용하시겠습니까?'};
  const menu=allowedWorkspaceMenu(access,operation,fields.menu);
  if(!menu)throw new CareError(403,'permission_denied','선택한 메뉴에서 이 업무를 수행할 권한이 없습니다.');
  let subjectLabel=menu.subject==='resident'?'수급자':menu.subject==='staff'?'직원':'시설';
  if(operation==='workspace.record'){
    if(menu.subject!=='facility'){
      if(!fields.subjectId && typeof fields.subjectName==='string' && fields.subjectName.trim()){
        const target=fields.subjectName.trim();
        const hits=menu.subject==='resident'?
          db().prepare("SELECT id,name||' · '||birth_date AS label FROM resident WHERE replace(name,' ','')=replace(?,' ','') ORDER BY id").all(target):
          db().prepare('SELECT google_sub AS id,email AS label FROM staff WHERE email=? OR google_sub=?').all(target,target);
        if(hits.length===1)fields.subjectId=String(hits[0].id);
        else ask('subjectId',hits.length?'대상 번호 ('+hits.map(r=>r.id+' · '+r.label).join(', ')+')':subjectLabel+'의 등록된 이름 또는 번호');
      }
      if(fields.subjectId!=null){
        const person=menu.subject==='resident'?db().prepare('SELECT name label FROM resident WHERE id=?').get(String(fields.subjectId)):
          db().prepare('SELECT email label FROM staff WHERE google_sub=?').get(String(fields.subjectId));
        if(!person){delete fields.subjectId;ask('subjectId','확인 가능한 '+subjectLabel+' 번호');}
        else subjectLabel=String(person.label)+' ('+fields.subjectId+')';
      }else if(!missing.includes('subjectId'))ask('subjectId',subjectLabel+' 이름 또는 번호');
    }
    delete fields.subjectName;
    if(fields.date==null)ask('date','업무 일자');
  }
  if(operation==='workspace.list'){
    if(!fields.from)ask('from','조회 시작일');
    if(!fields.to)ask('to','조회 종료일');
  }
  if(operation==='workspace.correct'||operation==='workspace.corrections'){
    if(!fields.recordId)ask('recordId','원기록 번호');
    if(operation==='workspace.correct'){
      if(!fields.expectedRevision)ask('expectedRevision','현재 수정 차수');
      if(!fields.reason)ask('reason','정정 사유');
    }
  }
  const values=isObject(fields.values)?fields.values:{};
  if(operation==='workspace.record'||operation==='workspace.correct'){
    for(const key of Object.keys(values))if(!menu.fields?.some(f=>f.key===key))delete values[key];
    for(const f of menu.fields??[]){
      const value=values[f.key];
      const invalid=(value!=null && value!=='') && (f.type==='number'?typeof value!=='number'||!Number.isFinite(value):
        typeof value!=='string'||(f.options&&!f.options.includes(value))||(f.type==='date'&&!/^\d{4}-\d{2}-\d{2}$/.test(value))
        ||(f.type==='time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)));
      if(invalid)delete values[f.key];
      if(invalid || ((value==null || value==='') && f.required!==false))
        ask('values.'+f.key,f.label+(f.options?' ('+f.options.join(' / ')+')':''));
    }
    fields.values=values;
  }
  const lines=[menu.title, ...(fields.date?['업무 일자 · '+fields.date]:[]),...(menu.subject!=='facility'&&fields.subjectId?['대상 · '+subjectLabel]:[]),
    ...(menu.fields??[]).filter(f=>values[f.key]!=null).map(f=>f.label+' · '+values[f.key])];
  for(const key of ['recordId','expectedRevision','reason','performer','proxyReason'])if(fields[key]!=null)lines.push(workspaceLabels[key]+' · '+fields[key]);
  return {missing,message:missing.length?menu.title+'에 필요한 항목을 알려주세요. '+hints.join(', '):lines.join('\n')};
}

type DisplayTable={columns:string[];rows:(string|number)[][]};
export function workspaceTable(op:string,result:Fields):DisplayTable|undefined{
  if(!result || typeof result!=='object')return;
  if(op==='workspace.schema' && Array.isArray(result.menus)){
    return {columns:['메뉴 번호','업무','권한','입력 항목'],rows:result.menus.map((r:WorkspaceDefinition&{writable:boolean;title:string})=>[
      r.code,r.title,r.writable?'작성·조회':'조회',(r.fields??[]).map(f=>f.label+(f.required===false?' (선택)':' (필수)')+(f.options?' · '+f.options.join(' / '):'')).join('\n')||'원기록 조회'
    ])};
  }
  if(op==='workspace.list' && Array.isArray(result.coverage)){
    return {columns:['대상','확인 항목','최근 상태','일자','작성자','원기록 번호'],rows:result.coverage.map(c=>[c.subjectName,c.category,c.status,c.date??'—',c.recorder??'—',c.recordId??'—'])};
  }
  if(op==='workspace.list' && Array.isArray(result.rows)){
    return {columns:['업무 일자','대상','기록 내용','원기록 번호'],rows:result.rows.map(r=>{
      const def=workspaceByCode.get(r.code);
      const labels:Record<string,string>={revision:'차수',reviewState:'검토 상태',dailySummary:'집계',performer:'수행자',recorder:'작성자'};
      const details=Object.entries(r.values??{}).map(([k,v])=>(def?.fields?.find(f=>f.key===k)?.label??labels[k]??k)+' · '+String(v));
      return [r.date,r.subjectName,details.join('\n'),r.code+' · '+r.id];
    })};
  }
}
