import type {DatabaseSync} from 'node:sqlite';
import {requirePermission} from '../care/permissions.ts';
import type {WorkspaceRow,WorkspaceValues} from '../../pc/workspace-types.ts';

export function preparePatrol(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  if(row.date>today) throw Error('시설의 실제 태그 처리일을 입력해 주세요.');
  if(typeof v.tag!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{2,127}$/.test(v.tag)) throw Error('태그 코드는 3~128자의 영문·숫자·기호(._:-)로 입력해 주세요.');
  const registry=db.prepare(`SELECT id,values_json FROM pc_record WHERE menu_code='10-8' AND values_json->>'tag'=?
    AND values_json->>'action' IN ('태그 등록','태그 해제') ORDER BY id DESC LIMIT 1`).get(v.tag);
  const active=registry?JSON.parse(String(registry.values_json)) as WorkspaceValues:null;
  if(v.action==='태그 등록'){
    requirePermission(row.recorder,'pc.facility.write');
    if(registry) throw Error('이미 사용한 태그 코드입니다. 새 태그를 등록해 주세요.');
    if(!v.place) throw Error('태그를 설치한 장소가 필요합니다.');
    return;
  }
  if(!active || active.action!=='태그 등록') throw Error('현재 등록된 순회 태그를 확인해 주세요.');
  if(v.place && v.place!==active.place) throw Error('스캔 장소는 등록된 태그에서 확인합니다.');
  v.place=active.place;
  v['등록 번호']=Number(registry!.id);
  if(v.action==='태그 해제'){
    requirePermission(row.recorder,'pc.facility.write');
    if(!v.result) throw Error('태그 해제 사유가 필요합니다.');
    return;
  }
  if(row.date!==today) throw Error('스캔은 현재 시설 일자로 기록합니다.');
  if(db.prepare(`SELECT 1 FROM pc_record WHERE menu_code='10-8' AND values_json->>'action'='순회 스캔'
    AND values_json->>'tag'=? AND recorder=? AND recorded_at>=unixepoch()-3 LIMIT 1`).get(v.tag,row.recorder))
    throw Error('같은 직원이 방금 확인한 태그입니다.');
  v['스캔 시각']=new Date(Date.now()+9*3600000).toISOString().slice(0,19).replace('T',' ');
}
