import type {DatabaseSync} from 'node:sqlite';
import {requirePermission} from '../care/permissions.ts';
import type {WorkspaceRow,WorkspaceValues} from '../../pc/workspace-types.ts';

const dateHere=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
function latest(db:DatabaseSync){
  return db.prepare(`SELECT id,values_json FROM pc_record WHERE menu_code='10-5'
    AND values_json->>'status' IN ('공개 승인','해제') ORDER BY id DESC LIMIT 1`).get();
}
export function preparePublication(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  if(v.status==='사용') return;
  if(row.date>dateHere()) throw Error('공개 승인·해제는 실제 처리일로 기록해 주세요.');
  requirePermission(row.recorder,'pc.facility.write');
  const current=latest(db);
  if(v.status==='해제'){
    if(!current || current.id!==v.publicationId || JSON.parse(String(current.values_json)).status!=='공개 승인')
      throw Error('현재 게시된 공개 승인 번호를 확인해 주세요.');
    return;
  }
  if(!Number.isSafeInteger(v.institutionRecordId) || Number(v.institutionRecordId)<1)
    throw Error('공개할 기관 기본사항의 원기록 번호가 필요합니다.');
  const source=db.prepare("SELECT values_json FROM pc_record WHERE id=? AND menu_code='9-1' AND record_date<=?").get(v.institutionRecordId,dateHere());
  if(!source) throw Error('오늘까지 적용된 9-1 기관 기본사항의 원기록을 선택해 주세요.');
  const institution=JSON.parse(String(source.values_json)) as WorkspaceValues;
  v['공개 기관명']=String(institution.name);
  if(String(v.contact).includes('전화'))v['공개 대표 전화']=String(institution.phone);
  if(String(v.contact).includes('주소'))v['공개 주소']=String(institution.address);
}

export function publicFacility(db:DatabaseSync){
  const record=latest(db);
  if(!record) return null;
  const v=JSON.parse(String(record.values_json)) as WorkspaceValues;
  if(v.status!=='공개 승인') return null;
  const url=new URL(String(v.url));
  if(url.protocol!=='https:' || url.username || url.password) return null;
  return {name:String(v['공개 기관명']),title:String(v.title),href:url.href,domain:url.host,
    phone:v['공개 대표 전화']?String(v['공개 대표 전화']):null,address:v['공개 주소']?String(v['공개 주소']):null};
}
