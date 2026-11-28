import {requirePermission} from '../care/permissions.ts';

export function administrativeWriteAccess(code:string|undefined,input:unknown,actor:string) {
  if(!input || typeof input!=='object' || Array.isArray(input)) return;
  const values=input as Record<string,unknown>;
  const tagAdmin=code==='10-8' && (values.action==='태그 등록' || values.action==='태그 해제');
  const publish=code==='10-5' && (values.status==='공개 승인' || values.status==='해제');
  if(tagAdmin || publish) requirePermission(actor,'pc.facility.write');
}
