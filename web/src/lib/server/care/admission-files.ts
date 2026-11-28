import {db} from '../db.ts';
import {CareError,day,invalid,text} from './input.ts';
import {fileFields,initialStage,nextStages,type FileKind,type FileStage} from '../../pc/admission-files.ts';
type Fields=Record<string,unknown>;
function positive(value:unknown,key:string):number{
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<=0)invalid(key);
  return value;
}
function conflict(message:string):never{throw new CareError(409,'file_conflict',message);}
function residentExists(id:number){
  if(!db().prepare('SELECT 1 FROM resident WHERE id=?').get(id))throw new CareError(404,'resident_not_found','수급자를 찾을 수 없습니다.');
}
function event(fileId:number,revision:number,stage:FileStage,fields:Fields,actor:string){
  const occurredOn=day(fields.occurredOn,'발생일');
  const evidence=text(fields.evidence,'증빙 내용 또는 참조번호');
  const note=fields.note==null?null:text(fields.note,'설명·사유');
  db().prepare('INSERT INTO admission_file_event(file_id,revision,stage,occurred_on,actor,evidence,note) VALUES (?,?,?,?,?,?,?)')
    .run(fileId,revision,stage,occurredOn,actor,evidence,note);
  return {fileId,revision,stage};
}
export function startFile(residentId:number,f:Fields,actor:string){
  residentExists(residentId);
  const kind=text(f.kind,'업무 종류') as FileKind;
  if(!Object.hasOwn(fileFields,kind))invalid('업무 종류');
  if(!f.metadata||typeof f.metadata!=='object'||Array.isArray(f.metadata))invalid('업무 내용');
  const values=f.metadata as Fields;
  const metadata:Record<string,string>={};
  if(Object.keys(values).some(k=>!fileFields[kind].some(s=>s.key===k)))invalid('업무 내용');
  for(const field of fileFields[kind]){
    if(!field.required && values[field.key]==null)continue;
    const value=field.type==='date'?day(values[field.key],field.label):text(values[field.key],field.label);
    if(field.options&&!field.options.includes(value))invalid(field.label);
    metadata[field.key]=value;
  }
  if(metadata.until && metadata.until<metadata.from)invalid('적용 기간');
  const store=db();
  const stay=f.admissionId==null?null:positive(f.admissionId,'입소 건');
  if(stay!==null&&!store.prepare('SELECT 1 FROM admission WHERE id=? AND resident_id=?').get(stay,residentId))invalid('수급자 입소 건');
  const plan=f.planVersionId==null?null:positive(f.planVersionId,'계획 버전');
  const needsPlan=kind==='plan_explanation'||(kind==='external'&&metadata.task==='계획 통보');
  if(needsPlan){
    if(stay===null||plan===null||!store.prepare("SELECT 1 FROM care_plan_version WHERE id=? AND admission_id=? AND status='confirmed'").get(plan,stay))
      conflict('해당 수급자 입소 건의 확정 계획을 선택해 주세요.');
  }else if(plan!==null)invalid('계획 버전');
  if(kind==='contract'){
    const grade=store.prepare('SELECT 1 FROM recognition WHERE resident_id=? AND effective_on<=? AND valid_until>=?')
      .get(residentId,metadata.from,metadata.until);
    if(!grade && !metadata.exception)conflict('계약 기간을 포함하는 인정 정보가 없습니다. 기간을 확인하거나 예외 검토 사유를 입력해 주세요.');
  }
  const previous=f.predecessorId==null?null:positive(f.predecessorId,'이전 문서');
  if(previous!==null){
    if(!store.prepare('SELECT 1 FROM admission_file WHERE id=? AND resident_id=? AND kind=?').get(previous,residentId,kind))invalid('이전 문서');
    if(store.prepare('SELECT 1 FROM admission_file WHERE predecessor_id=?').get(previous))conflict('이미 후속 문서가 있습니다.');
    text(f.note,'개정 사유');
  }
  const fileId=Number(store.prepare(`INSERT INTO admission_file(resident_id,admission_id,plan_id,kind,predecessor_id,metadata,created_by)
    VALUES(?,?,?,?,?,?,?)`).run(residentId,stay,plan,kind,previous,JSON.stringify(metadata),actor).lastInsertRowid);
  return event(fileId,1,initialStage[kind],f,actor);
}
export function advanceFile(fileId:number,f:Fields,actor:string){
  const store=db();
  const row=store.prepare(`SELECT a.kind,e.stage,e.revision,e.occurred_on FROM admission_file a JOIN admission_file_event e ON e.file_id=a.id
    WHERE a.id=? ORDER BY e.revision DESC LIMIT 1`).get(fileId);
  if(!row)throw new CareError(404,'file_not_found','업무 문서를 찾을 수 없습니다.');
  if(store.prepare('SELECT 1 FROM admission_file WHERE predecessor_id=?').get(fileId))conflict('개정된 문서입니다. 후속 문서를 선택해 주세요.');
  if(positive(f.expectedRevision,'수정 차수')!==row.revision)conflict('최신 처리 이력을 다시 조회해 주세요.');
  const target=text(f.stage,'처리 단계') as FileStage;
  if(!nextStages(row.kind as FileKind,row.stage as FileStage).includes(target))conflict('현재 단계에서 선택할 수 없는 처리입니다.');
  if(['failed','returned','declined'].includes(target))text(f.note,'실패·보완·거부 사유');
  if(day(f.occurredOn,'발생일')<String(row.occurred_on))text(f.note,'날짜 선후 검토 사유');
  return event(fileId,Number(row.revision)+1,target,f,actor);
}
export function residentFiles(residentId:number){
  residentExists(residentId);
  const rows=db().prepare(`SELECT a.id,a.kind,a.metadata,a.admission_id AS admissionId,a.plan_id AS planVersionId,
    a.predecessor_id AS predecessorId,e.revision,e.stage,e.occurred_on AS occurredOn,e.actor,e.evidence,e.note
    FROM admission_file a JOIN admission_file_event e ON e.file_id=a.id WHERE a.resident_id=?
    ORDER BY a.id DESC,e.revision DESC`).all(residentId);
  return {residentId,rows:rows.map(row=>({...row,metadata:JSON.parse(String(row.metadata))}))};
}
