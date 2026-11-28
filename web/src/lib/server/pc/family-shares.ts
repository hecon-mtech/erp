import {createHash,timingSafeEqual} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {db} from '../db.ts';
import {CareError,day,id,invalid,text} from '../care/input.ts';
import {requirePermission} from '../care/permissions.ts';

const hash = (s:string)=>createHash('sha256').update(s).digest('hex');
const localDay = ()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const scopeOK = (grant:string,scope:string)=> (scope==='days' && ['월간 제공일','월간 제공일 및 식사 제공 내역'].includes(grant))
  || (scope==='meals' && grant==='월간 제공일 및 식사 제공 내역');
function activeGrant(store:DatabaseSync, resident:number, account:string){
  return store.prepare(`SELECT id,values_json->>'status' AS status,values_json->>'scope' AS scope FROM pc_record
    WHERE menu_code='10-6' AND resident_id=? AND record_date<=? AND values_json->>'account'=?
    ORDER BY record_date DESC,id DESC LIMIT 1`).get(resident,localDay(),account);
}

export function issueShare(f:Record<string,unknown>,actor:string) {
  requirePermission(actor,'month_review.write');
  const resident=id(String(f.residentId)), grantId=id(String(f.grantId)),reportId=id(String(f.reportId));
  const store=db();
  const grant=store.prepare(`SELECT values_json->>'account' AS account FROM pc_record WHERE menu_code='10-6' AND id=? AND resident_id=?`).get(grantId,resident);
  const scope=text(f.scope,'공개 범위');
  const active=grant?activeGrant(store,resident,String(grant.account)):null;
  if(!active || active.id!==grantId || active.status!=='승인' || !scopeOK(String(active.scope),scope))
    throw new CareError(403,'grant_unavailable','현재 승인된 보호자와 공개 범위를 확인해 주세요.');
  if(!store.prepare('SELECT id FROM care_month_report WHERE id=? AND resident_id=?').get(reportId,resident))
    throw new CareError(404,'report_not_found','해당 수급자의 확정된 월간 기록을 찾을 수 없습니다.');
  const expires=Math.floor(Date.parse(day(f.expiresOn,'만료일')+'T00:00:00+09:00')/1000)+86400;
  if(expires<=Date.now()/1000) invalid('만료일');
  const link=text(f.linkDigest,'링크 해시'),proof=text(f.proofDigest,'확인코드 해시');
  if(!/^[0-9a-f]{64}$/.test(link) || !/^[0-9a-f]{64}$/.test(proof) || link===proof) invalid('공개 링크·확인 코드 해시');
  if(store.prepare('SELECT 1 FROM family_document_share WHERE link_digest=?').get(link))
    throw new CareError(409,'link_used','새 링크를 생성해 주세요.');
  const share=store.prepare(`INSERT INTO family_document_share(resident_id,grant_id,account,report_id,scope,expires_at,link_digest,proof_digest,created_by)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(resident,grantId,String(grant!.account),reportId,scope,expires,link,proof,actor);
  return {shareId:Number(share.lastInsertRowid),residentId:resident,reportId,scope,expiresOn:f.expiresOn};
}
export function revokeShare(shareId:number,f:Record<string,unknown>,actor:string){
  const reason=text(f.reason,'회수 사유');
  const store=db();
  if(!store.prepare('SELECT 1 FROM family_document_share WHERE id=?').get(shareId))
    throw new CareError(404,'share_not_found','문서 공유 건을 찾을 수 없습니다.');
  if(!store.prepare('UPDATE family_document_share SET revoked_at=unixepoch(),revoked_by=?,revoke_reason=? WHERE id=? AND revoked_at IS NULL').run(actor,reason,shareId).changes)
    throw new CareError(409,'share_revoked','이미 회수된 문서입니다.');
  return {shareId,revoked:true};
}
function denied():never{
  throw new CareError(403,'document_unavailable','문서를 열 수 없습니다. 링크·확인 코드 또는 시설의 공개 승인을 확인해 주세요.');
}

export function openDocument(f:Record<string,unknown>){
  const token=f.token, proof=f.proof;
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||typeof proof!=='string'||!/^[a-f0-9]{32}$/.test(proof)) denied();
  const requestKey=text(f.requestId,'열람 요청');
  if(!/^[0-9a-f-]{36}$/.test(requestKey))invalid('열람 요청');
  const store=db();
  store.exec('BEGIN IMMEDIATE');
  try{
    const share=store.prepare(`SELECT s.id,s.grant_id,s.resident_id,s.account,s.scope,s.proof_digest,s.report_id,
      m.month,m.version,m.snapshot FROM family_document_share s JOIN care_month_report m ON m.id=s.report_id AND m.resident_id=s.resident_id
      WHERE s.link_digest=? AND s.revoked_at IS NULL AND s.expires_at>unixepoch()`).get(hash(token));
    if(!share || !timingSafeEqual(Buffer.from(String(share.proof_digest),'hex'),Buffer.from(hash(proof),'hex'))) denied();
    const current=activeGrant(store,Number(share.resident_id),String(share.account));
    if(!current || current.id!==share.grant_id || current.status!=='승인' || !scopeOK(String(current.scope),String(share.scope))) denied();
    type Day={date:string;source?:{meals?:{serviceCode:string;status:string;actualDiet:string|null}[]}};
    const archive=JSON.parse(String(share.snapshot)) as {resident:{name:string};days:Day[]};
    const result={resident:archive.resident.name,month:String(share.month),version:Number(share.version),scope:String(share.scope),
      days:archive.days.map(d=>({date:d.date,meals:share.scope==='meals'?(d.source?.meals??[]).map(m=>({
        serving:m.serviceCode.replace(/^meal\./,''),status:m.status,diet:m.actualDiet
      })):[]}))};
    store.prepare('INSERT OR IGNORE INTO family_document_view(share_id,request_key) VALUES (?,?)').run(share.id,requestKey);
    store.exec('COMMIT');return result;
  }catch(e){store.exec('ROLLBACK');throw e;}
}
