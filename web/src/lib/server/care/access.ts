import type { RequestEvent } from '@sveltejs/kit';
import operations from '../../../../codemode/operations.json';
import { authenticatedStaff } from '../staff-session.ts';
import { requirePermission } from './permissions.ts';
import { permissionSet, workspaceAccess } from '../pc/access.ts';
import { CareError } from './input.ts';

const routes = new Map(
  operations.flatMap(op => [op.method,...(op.legacyMethods??[])].map(method =>
    [method + ' ' + op.path.replace(/\{(\w+)\}/g, '[$1]'), op] as const))
);
export const codeModeRoute = '/api/code-mode/execute';

export function authorize(event: RequestEvent) {
  const staff = authenticatedStaff(event.cookies);
  if (!staff) throw new CareError(401, 'login_required', '직원 로그인이 필요합니다.');
  const route = event.route.id;
  if (route === codeModeRoute && event.request.method === 'POST') return { staff, operation: null };
  if ((route === '/api/chat' || route === '/api/meal-chat') && event.request.method === 'POST') {
    const grants=permissionSet(staff.id);
    if(!grants.size)throw new CareError(403,'permission_denied','등록된 업무 권한이 없습니다.');
    return { staff, operation: null };
  }
  if(event.request.method==='GET' && route==='/api/residents/[residentId]/evidence/qr'){
    requirePermission(staff.id,'care.read');
    requirePermission(staff.id,'evidence.capture');
    return {staff,operation:null};
  }
  if((event.request.method==='GET' && route==='/api/residents/[residentId]/evidence/[photoId]') ||
     (event.request.method==='POST' && route==='/api/residents/[residentId]/evidence/[photoId]/description')){
    requirePermission(staff.id,'care.read');
    return {staff,operation:null};
  }
  const method = event.request.method === 'HEAD' ? 'GET' : event.request.method;
  const op = routes.get(method + ' ' + route);
  if (!op?.permission)
    throw new CareError(403, 'permission_denied', '이 업무를 처리할 권한이 없습니다.');
  requirePermission(staff.id, op.permission);
  if(op.operation==='evidence.captureQr') requirePermission(staff.id,'care.read');
  if(op.operation==='family.shareIssue') requirePermission(staff.id,'month_review.write');
  if (op.operation.startsWith('review.')) {
    requirePermission(staff.id,'care.read');
    requirePermission(staff.id,'pc.care.read');
  }
  if(op.operation==='workspace.correct'||op.operation==='workspace.corrections')
    workspaceAccess(staff.id,event.params.menu,op.operation==='workspace.correct');
  if (op.operation==='workspace.record'||op.operation==='workspace.list')
    workspaceAccess(staff.id,event.params.menu,op.operation==='workspace.record');
  return { staff, operation: op.operation };
}
