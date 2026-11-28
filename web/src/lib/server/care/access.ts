import type { RequestEvent } from '@sveltejs/kit';
import operations from '../../../../codemode/operations.json';
import { authenticatedStaff } from '../staff-session.ts';
import { requirePermission } from './permissions.ts';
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
  if (route === '/api/meal-chat' && event.request.method === 'POST') {
    requirePermission(staff.id, 'care.read');
    return { staff, operation: null };
  }
  const method = event.request.method === 'HEAD' ? 'GET' : event.request.method;
  const op = routes.get(method + ' ' + route);
  if (!op?.permission)
    throw new CareError(403, 'permission_denied', '이 업무를 처리할 권한이 없습니다.');
  requirePermission(staff.id, op.permission);
  return { staff, operation: op.operation };
}
