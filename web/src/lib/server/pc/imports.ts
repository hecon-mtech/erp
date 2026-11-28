import {checkReferenceRows,commitReferenceRows} from './reference-imports.ts';
import {importEntity,importTotals,type Entity,type ImportCheck} from '../../pc/import-types.ts';
import { db } from '../db.ts';
import { CareError, day, invalid, text } from '../care/input.ts';

type RowCheck=ImportCheck;
function rowsAndTotals(source:string,rows:unknown[]) {
  const store=db(), seenKeys=new Set<string>(), claimedIds=new Set<number>(), plannedNames=new Set<string>();
  const mapped=store.prepare('SELECT resident_id FROM resident_import_key WHERE source=? AND source_key=?');
  const claimed=store.prepare('SELECT source_key FROM resident_import_key WHERE source=? AND resident_id=?');
  const get=store.prepare('SELECT name,birth_date FROM resident WHERE id=?');
  const similar=store.prepare('SELECT id FROM resident WHERE name=? AND birth_date=? LIMIT 1');
  const checked:RowCheck[]=rows.map((raw,index)=>{
    const r=(raw && typeof raw==='object' && !Array.isArray(raw)?raw:{}) as Record<string,unknown>;
    const item:RowCheck={line:index+1,sourceKey:String(r.sourceKey??'').trim(),name:String(r.name??'').trim(),birthDate:String(r.birthDate??'').trim(),
      targetId:null,status:'error',error:null};
    try{
      const {sourceKey,name,birthDate}=item;
      if(Object.keys(r).some(k=>!['sourceKey','name','birthDate','targetId'].includes(k)))invalid('지원하지 않는 열');
      if(typeof r.sourceKey!=='string'||!sourceKey||sourceKey.length>200)invalid('외부 원본 키');
      if(typeof r.name!=='string'||!name||name.length>200)invalid('이름');
      day(r.birthDate,'생년월일');
      if(seenKeys.has(sourceKey))invalid('배치 내 중복 원본 키');
      seenKeys.add(sourceKey);
      const prior=mapped.get(source,sourceKey);
      let id=prior?Number(prior.resident_id):null;
      if(r.targetId!=null){
        if(typeof r.targetId!=='number'||!Number.isSafeInteger(r.targetId)||r.targetId<1)invalid('기존 수급자 번호');
        if(id!==null && id!==r.targetId)invalid('기존 대응 수급자 번호 충돌');
        id=r.targetId;
      }
      if(id!==null){
        const person=get.get(id);
        if(!person || person.name!==name || person.birth_date!==birthDate)invalid('대상 번호·이름·생년월일 대조');
        const other=claimed.get(source,id);
        if(other && other.source_key!==sourceKey)invalid('다른 원본 키에 연결된 수급자');
        if(claimedIds.has(id))invalid('배치 내 중복 대상 번호');
        claimedIds.add(id);
        Object.assign(item,{status:prior?'mapped':'link',targetId:id});
      }else{
        if(similar.get(name,birthDate))invalid('동일 이름·생년월일이 존재합니다. 기존 수급자 번호');
        const identity=JSON.stringify([name,birthDate]);
        if(plannedNames.has(identity))invalid('배치 내 동일 이름·생년월일');
        plannedNames.add(identity);
        item.status='create';
      }
    }catch(e){
      if(!(e instanceof CareError))throw e;
      item.error=e.message;
    }
    return item;
  });
  return {rows:checked,totals:importTotals(checked)};
}

export function previewImport(fields:Record<string,unknown>,actor:string){
  const source=text(fields.source,'원본 시스템');
  if(source.length>200)invalid('원본 시스템 이름 길이');
  let entity:Entity;
  try{entity=importEntity(fields.entity);}catch{invalid('이전 자료 유형');}
  const rows=fields.rows;
  if(!Array.isArray(rows)||rows.length===0||rows.length>1000)invalid('시험 이전 행 수(1~1000)');
  const data=JSON.stringify({entity,rows});
  if(data.length>1_000_000)invalid('배치 크기');
  const preview=entity==='resident'?rowsAndTotals(source,rows):checkReferenceRows(entity,source,rows);
  const record=db().prepare(`INSERT INTO resident_import_batch(source,status,data_json,preview_json,created_by)
    VALUES (?,'preview',?,?,?)`).run(source,data,JSON.stringify(preview),actor);
  return {batchId:Number(record.lastInsertRowid),entity,source,status:'preview',...preview};
}
function batch(id:number){
  const r=db().prepare('SELECT * FROM resident_import_batch WHERE id=?').get(id);
  if(!r)throw new CareError(404,'batch_not_found','가져오기 배치를 찾을 수 없습니다.');
  return r;
}
export function getImport(id:number){
  const r=batch(id);
  return {batchId:id,entity:importEntity(JSON.parse(String(r.data_json)).entity),source:String(r.source),status:String(r.status),
    ...JSON.parse(String(r.result_json??r.preview_json)) as ReturnType<typeof rowsAndTotals>};
}
export function confirmImport(id:number,actor:string){
  const r=batch(id);
  if(r.status==='confirmed')return getImport(id);
  const stored=JSON.parse(String(r.data_json));
  const entity=importEntity(stored.entity),source=String(r.source);
  const raw:unknown[]=Array.isArray(stored)?stored:stored.rows;
  const check=entity==='resident'?rowsAndTotals(source,raw):checkReferenceRows(entity,source,raw);
  if(check.totals.error)throw new CareError(409,'import_invalid','행 오류를 해결하고 새 시험 이전을 실행해 주세요.');
  if(JSON.stringify(check)!==String(r.preview_json))
    throw new CareError(409,'preview_stale','시험 이전 이후 대상 데이터가 바뀌었습니다. 새 시험 이전을 실행해 주세요.');
  const insert=db().prepare('INSERT INTO resident(name,birth_date) VALUES (?,?)');
  const link=db().prepare('INSERT INTO resident_import_key(source,source_key,resident_id,batch_id) VALUES (?,?,?,?)');
  if(entity!=='resident')commitReferenceRows(entity,source,id,check.rows);
  else for(const row of check.rows){
    if(row.status==='mapped')continue;
    if(row.status==='create')row.targetId=Number(insert.run(row.name,row.birthDate).lastInsertRowid);
    link.run(source,row.sourceKey,row.targetId,id);
  }
  db().prepare("UPDATE resident_import_batch SET status='confirmed',result_json=?,confirmed_by=?,confirmed_at=unixepoch() WHERE id=?")
    .run(JSON.stringify(check),actor,id);
  return getImport(id);
}
