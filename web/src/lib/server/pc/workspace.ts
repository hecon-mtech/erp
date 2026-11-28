import {correctableMenus} from '../../pc/workspaces.ts';
import {requirePermission} from '../care/permissions.ts';
import {annualChecks} from './periods.ts';
import { db } from '../db.ts';
import { CareError,day,id,invalid,text } from '../care/input.ts';
import { definition } from './access.ts';
import type {WorkspaceDefinition,WorkspaceRow,WorkspaceValues} from '../../pc/workspace-types.ts';
import {clinicalReport,clinicalValidate} from '../../pc/domains/clinical-rules.ts';
import {operationsReport,operationsValidate} from '../../pc/domains/operations-rules.ts';
import {administrationReport,administrationValidate} from '../../pc/domains/administration-rules.ts';
import {beforeOperationsWrite,annotateOperationsRead} from './operations.ts';
import {beforeAdministrationWrite,annotateAdministrationRead} from './administration.ts';
import {clinicalLegacyRows,beforeClinicalWrite} from './clinical.ts';

function parseValues(menu:WorkspaceDefinition,input:unknown):WorkspaceValues {
  if(!input||typeof input!=='object'||Array.isArray(input))invalid('업무 항목');
  const fields=menu.fields??[];
  for(const key of Object.keys(input))if(!fields.some(f=>f.key===key))invalid('정의되지 않은 항목 '+key);
  const values:WorkspaceValues={};
  for(const field of fields){
    const v=(input as Record<string,unknown>)[field.key];
    if(v==null||v===''){
      if(field.required!==false)invalid(field.label);
      continue;
    }
    if(field.type==='number'){
      if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER)invalid(field.label);
      values[field.key]=v;
    }else{
      const value=text(v,field.label);
      if(value.length>8000)invalid(field.label);
      if(field.type==='date')day(value,field.label);
      if(field.type==='time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))invalid(field.label);
      if(field.type==='choice'&&!field.options?.includes(value))invalid(field.label);
      values[field.key]=value;
    }
  }
  return values;
}

export function saveRecord(code:string,fields:Record<string,unknown>,actor:string){
  const menu=definition(code);
  const date=day(fields.date,'업무 일자');
  const values=parseValues(menu,fields.values);
  const store=db();
  let residentId:number|null=null;
  let staffId:string|null=null;
  if(menu.subject==='resident')residentId=id(text(fields.subjectId,'수급자 번호'));
  if(menu.subject==='staff')staffId=text(fields.subjectId,'직원 번호');
  if(menu.subject==='facility'&&fields.subjectId!=null)invalid('시설 기록의 개인 번호');
  const subject=residentId!==null?store.prepare('SELECT name FROM resident WHERE id=?').get(residentId):
    staffId!==null?store.prepare('SELECT email AS name FROM staff WHERE google_sub=?').get(staffId):{name:'시설'};
  if(!subject)throw new CareError(404,'subject_not_found','등록된 대상을 찾을 수 없습니다.');
  const row:WorkspaceRow={id:0,code,date,values,subjectId:residentId!==null?String(residentId):staffId,subjectName:String(subject.name),recorder:actor};
  try{
    clinicalValidate(code,values);
    operationsValidate(code,values);
    administrationValidate(code,values);
    beforeClinicalWrite(row,store);
    beforeOperationsWrite(row,store);
    beforeAdministrationWrite(row,store);
  }catch(e){
    if(e instanceof CareError)throw e;
    if(e instanceof Error && !('errcode' in e))throw new CareError(400,'invalid_record',e.message);
    throw e;
  }
  if(correctableMenus.has(code)){
    const performer=fields.performer==null?actor:text(fields.performer,'실제 수행자');
    if(performer!==actor){
      requirePermission(actor,'care.proxy');
      if(!store.prepare('SELECT 1 FROM staff WHERE google_sub=?').get(performer))invalid('실제 수행자');
      row.values.proxyReason=text(fields.proxyReason,'대리 입력 사유');
    }
    row.values.performer=performer;
  }else if(fields.performer!=null||fields.proxyReason!=null)invalid('대리 입력 지원 메뉴');
  const result=store.prepare('INSERT INTO pc_record(menu_code,record_date,resident_id,staff_id,values_json,recorder) VALUES (?,?,?,?,?,?)')
    .run(code,date,residentId,staffId,JSON.stringify(row.values),actor);
  return {...row,id:Number(result.lastInsertRowid)};
}

export function listRecords(code:string,args:URLSearchParams){
  const menu=definition(code);
  const from=day(args.get('from'),'조회 시작일'),to=day(args.get('to'),'조회 종료일');
  if(from>to)invalid('조회 기간');
  const sources=menu.sources?.length?menu.sources:[code];
  const interval=code==='8-3'?"coalesce(values_json->>'until',record_date)>=? AND record_date<=?":"record_date BETWEEN ? AND ?";
  const rows:WorkspaceRow[]=db().prepare(`
    SELECT p.id,menu_code AS code,record_date AS date,coalesce(CAST(resident_id AS TEXT),staff_id) AS subjectId,
      coalesce(r.name,s.email,'시설') AS subjectName,values_json,recorder
    FROM pc_record p LEFT JOIN resident r ON p.resident_id=r.id LEFT JOIN staff s ON p.staff_id=s.google_sub
    WHERE coalesce(values_json->>'cancelled',0)=0 AND menu_code IN (SELECT value FROM json_each(?)) AND ${interval} ORDER BY record_date,p.id
  `).all(JSON.stringify(sources),code==='8-11'?'0001-01-01':from,to).map(r=>({id:Number(r.id),code:String(r.code),date:String(r.date),
    subjectId:r.subjectId===null?null:String(r.subjectId),subjectName:String(r.subjectName),values:JSON.parse(String(r.values_json)),recorder:String(r.recorder)}));
  if(sources.includes('2-1-1'))rows.push(...clinicalLegacyRows('2-1-1',from,to));
  let result=clinicalReport(code,rows);
  result=operationsReport(code,result);
  result=administrationReport(code,result);
  result=annotateOperationsRead(code,result,db());
  result=annotateAdministrationRead(code,result,db(),from,to);
  const subject=args.get('subjectId');
  const name=args.get('name')?.trim();
  const coverage=annualChecks(code,result,db(),subject,name);
  return {menu:code,from,to,...(coverage?{coverage}:{}),rows:result.filter(r=>(!subject||r.subjectId===subject)&&(!name||r.subjectName.includes(name)))};
}


export function correctRecord(code:string,recordId:number,f:Record<string,unknown>,actor:string){
  if(!correctableMenus.has(code))throw new CareError(405,'correction_unavailable','이 메뉴에는 전용 변경 절차가 필요합니다.');
  const store=db();
  const old=store.prepare('SELECT * FROM pc_record WHERE id=? AND menu_code=?').get(recordId,code);
  if(!old)throw new CareError(404,'record_not_found','지정한 메뉴의 원기록을 찾을 수 없습니다.');
  const version=Number(store.prepare('SELECT count(*) AS n FROM pc_record_revision WHERE record_id=?').get(recordId)!.n)+1;
  if(f.expectedRevision!==version)throw new CareError(409,'revision_conflict','최신 원기록을 다시 조회해 주세요.');
  const reason=text(f.reason,'정정 사유');
  const values=parseValues(definition(code),f.values);
  const previous=JSON.parse(String(old.values_json));
  if(previous.cancelled)throw new CareError(409,'cancelled_record','이미 취소한 사건입니다.');
  if(f.cancelled===true&&code!=='2-1')invalid('제공 사건 취소');
  const row:WorkspaceRow={code,id:recordId,date:String(old.record_date),subjectId:String(old.resident_id),subjectName:'',
    recorder:String(old.recorder),values};
  try{clinicalValidate(code,values);beforeClinicalWrite(row,store);}
  catch(e){throw new CareError(400,'invalid_record',e instanceof Error?e.message:'정정 내용을 확인해 주세요.');}
  for(const key of ['performer','proxyReason'])if(previous[key]!==undefined)values[key]=previous[key];
  const updated=JSON.stringify(f.cancelled===true?{...previous,cancelled:1}:values);
  store.prepare('INSERT INTO pc_record_revision(record_id,revision,prior_json,revised_json,reason,actor) VALUES (?,?,?,?,?,?)')
    .run(recordId,version+1,old.values_json,updated,reason,actor);
  store.prepare('UPDATE pc_record SET values_json=? WHERE id=?').run(updated,recordId);
  return {recordId,revision:version+1,values:JSON.parse(updated)};
}
export function corrections(code:string,recordId:number){
  const row=db().prepare('SELECT values_json FROM pc_record WHERE menu_code=? AND id=?').get(code,recordId);
  if(!row)throw new CareError(404,'record_not_found','지정한 메뉴의 원기록을 찾을 수 없습니다.');
  const history=db().prepare('SELECT revision,prior_json,revised_json,reason,actor,recorded_at FROM pc_record_revision WHERE record_id=? ORDER BY revision').all(recordId)
    .map(({prior_json,revised_json,...item})=>({...item,revision:Number(item.revision),actor:String(item.actor),reason:String(item.reason),prior:JSON.parse(String(prior_json)),revised:JSON.parse(String(revised_json))}));
  return {recordId,revision:history.length+1,values:JSON.parse(String(row.values_json)),history};
}
