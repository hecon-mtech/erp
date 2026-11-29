import {db} from './db.ts';

export function subjectKey(required:string[]){
  if(required.includes('admissionId'))return 'admissionId';
  if(required.includes('residentId'))return 'residentId';
}

type Fields=Record<string,unknown>;

/** Resolve chat-only subject hints before calculating the business operation's missing fields. */
export function resolveSubject(required:string[],schema:string[],fields:Fields){
  const key=subjectKey(schema);
  if(!key || (!subjectKey(required) && !fields.name && fields.residentId==null && fields.admissionId==null))return;
  const name=typeof fields.name==='string'?fields.name.trim():'';
  if(!name && fields.residentId==null && fields.admissionId==null)
    return {missing:['name'],message:'대상 수급자의 이름을 알려주세요.'};
  const store=db();
  const residentId=fields.residentId==null?null:Number(fields.residentId);
  const admissionId=fields.admissionId==null?null:Number(fields.admissionId);
  const candidates=store.prepare(`SELECT r.id,r.name FROM resident r
    WHERE (?='' OR replace(r.name,' ','')=replace(?,' ',''))
    AND (? IS NULL OR r.id=?) AND (? IS NULL OR EXISTS(
      SELECT 1 FROM admission a WHERE a.id=? AND a.resident_id=r.id))
    ORDER BY r.id`).all(name,name,residentId,residentId,admissionId,admissionId);
  if(candidates.length!==1){
    delete fields.residentId;
    delete fields.admissionId;
    if(!candidates.length){
      delete fields.name;
      return {missing:['name'],message:'입력한 대상으로 수급자를 확인할 수 없습니다. 등록된 이름을 확인해 주세요.'};
    }
    return {missing:['residentId'],message:'같은 이름의 수급자가 있습니다. 수급자 번호를 알려주세요. '+candidates.map(p=>p.id+'번').join(', ')};
  }
  fields.residentId=Number(candidates[0].id);
  fields.name=String(candidates[0].name);
  if(key==='admissionId' && admissionId===null){
    const stays=store.prepare('SELECT id FROM admission WHERE resident_id=? ORDER BY admitted_at DESC').all(Number(fields.residentId));
    if(stays.length===0){
      const message=fields.name+' 어르신의 입소 기록이 없습니다. 대상 수급자를 다시 확인해 주세요.';
      delete fields.name;
      delete fields.residentId;
      return {missing:['name'],message};
    }
    if(stays.length>1)return {missing:['admissionId'],message:fields.name+' 어르신의 입소 기록이 여러 건입니다. 입소 건 번호를 알려주세요. '+stays.map(s=>s.id+'번').join(', ')};
    fields.admissionId=Number(stays[0].id);
  }
}
