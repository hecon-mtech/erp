import { db } from '../db.ts';
import { CareError } from './input.ts';

export function requirePermission(staffId: string, permission: string) {
  const grant = db()
    .prepare(
      `
    SELECT 1 FROM staff_role r JOIN role_permission p ON p.role=r.role
    WHERE r.staff_id=? AND p.permission=? LIMIT 1
  `
    )
    .get(staffId, permission);
  if (!grant) throw new CareError(403, 'permission_denied', '이 업무를 처리할 권한이 없습니다.');
}
