import {createHash} from 'node:crypto';
import {db} from '../db.ts';
import {CareError,day,invalid,text} from '../care/input.ts';
import {importColumns,importTotals,type Entity,type ImportCheck} from '../../pc/import-types.ts';

type Reference=Exclude<Entity,'resident'>;
type Input=Record<string,unknown>;
function matchReference(entity:Reference,r:Input,target:string|null){
  const store=db();
  if(entity==='staff'){
    const email=text(r.email,'직원 이메일');
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))invalid('직원 이메일');
    const found=store.prepare('SELECT google_sub id FROM staff WHERE lower(email)=lower(?) AND (? IS NULL OR google_sub=?)').all(email,target,target);
    if(!target && found.length)invalid('동일 이메일 직원이 있습니다. 검증할 기존 직원 번호');
    if(target && found.length!==1)invalid('직원 계정과 이메일 대응');
    return found[0]?String(found[0].id):null;
  }
  if(entity==='form'){
    const version=Number(r.version),tool=text(r.toolCode,'양식 도구 코드'),title=text(r.title,'양식명');
    if(!Number.isSafeInteger(version)||version<1)invalid('양식 버전');
    const found=store.prepare(`SELECT id FROM assessment_template_version WHERE tool_code=? AND version=? AND title=?`).get(tool,version,title);
    if(!found || (target!==null && target!==String(found.id)))invalid('설치된 양식 버전·도구 코드·명칭 대조');
    return String(found.id);
  }
  const code=entity==='institution'?'9-1':'9-3';
  const name=text(r.name,'대상 명칭');
  const rows=store.prepare('SELECT id,values_json FROM pc_record WHERE menu_code=? AND (? IS NULL OR CAST(id AS TEXT)=?)').all(code,target,target);
  let matches;
  if(entity==='institution'){
    const institutionId=text(r.institutionId,'장기요양기관 기호');
    matches=rows.filter(rr=>{const v=JSON.parse(String(rr.values_json));return v.name===name&&v.institutionId===institutionId;});
  }else{
    const unit=text(r.unit,'산정 단위'),category=text(r.category,'급여 구분'),from=day(r.from,'적용 시작일');
    matches=rows.filter(rr=>{const v=JSON.parse(String(rr.values_json));return v.item===name&&v.unit===unit&&v.category===category&&v.from===from;});
  }
  if(matches.length!==1)invalid('등록한 기관·품목 원기록과의 유일한 대응. 기존 대상 번호 또는 기준 자료');
  return String(matches[0].id);
}

export function checkReferenceRows(entity:Reference,source:string,rows:unknown[]){
  const checked:ImportCheck[]=[];
  const store=db();
  const seen=new Set<string>(),claimed=new Set<string>(),newEmails=new Set<string>();
  const existing=store.prepare('SELECT target_key FROM import_reference_key WHERE entity=? AND source=? AND source_key=?');
  const previous=store.prepare('SELECT source_key FROM import_reference_key WHERE entity=? AND source=? AND target_key=?');
  for(const [index,raw] of rows.entries()){
    const r=(raw && typeof raw==='object' && !Array.isArray(raw)?raw:{}) as Input;
    const item:ImportCheck={line:index+1,sourceKey:String(r.sourceKey??'').trim(),name:String(r.name??r.title??r.email??'').trim(),
      birthDate:'',targetId:null,status:'error',error:null};
    checked.push(item);
    try{
      const allowed=[...importColumns[entity],'targetId'];
      if(Object.keys(r).some(key=>!allowed.includes(key)))invalid('지원하지 않는 열');
      if(typeof r.sourceKey!=='string'||!item.sourceKey||item.sourceKey.length>200)invalid('원본 키');
      if(seen.has(item.sourceKey))invalid('배치 내 중복 원본 키');
      seen.add(item.sourceKey);
      const prior=existing.get(entity,source,item.sourceKey);
      const requested=r.targetId==null?null:String(r.targetId).trim();
      if(prior && requested && String(prior.target_key)!==requested)invalid('기존 대응 대상 충돌');
      const target=prior?String(prior.target_key):requested;
      const id=matchReference(entity,r,target);
      if(id){
        const other=previous.get(entity,source,id);
        if(other && other.source_key!==item.sourceKey)invalid('다른 원본 키에 이미 연결된 대상');
        if(claimed.has(id))invalid('배치 내 중복 대상');
        claimed.add(id);
        item.targetId=id;
        item.status=prior?'mapped':'link';
      }else{
        if(newEmails.has(item.name.toLowerCase()))invalid('배치 내 중복 이메일');
        newEmails.add(item.name.toLowerCase());
        item.status='create';
      }
    }catch(e){
      if(!(e instanceof CareError))throw e;
      item.error=e.message;
    }
  }
  return {rows:checked,totals:importTotals(checked)};
}

export function commitReferenceRows(entity:Reference,source:string,id:number,rows:ImportCheck[]){
  const store=db();
  const link=store.prepare(`INSERT INTO import_reference_key(source,entity,source_key,target_key,staff_id,record_id,template_id,batch_id)
    VALUES (?,?,?,?,?,?,?,?)`);
  for(const row of rows){
    if(row.status==='mapped')continue;
    if(row.status==='create'){
      if(entity!=='staff')invalid('참조 대상 종류');
      // Detached personnel record. The import never creates login sessions or role assignments.
      row.targetId='imported:'+createHash('sha256').update(JSON.stringify([source,row.sourceKey])).digest('hex');
      store.prepare('INSERT INTO staff(google_sub,email) VALUES (?,?)').run(row.targetId,row.name);
    }
    const target=String(row.targetId);
    link.run(source,entity,row.sourceKey,target,entity==='staff'?target:null,
      entity==='institution'||entity==='item'?Number(target):null,entity==='form'?Number(target):null,id);
  }
}
