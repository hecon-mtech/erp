import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const [action, staffId, role] = process.argv.slice(2);
if (!['list', 'grant', 'revoke'].includes(action) || (action !== 'list' && (!staffId || !role))) {
  throw new Error(
    '사용법: node database/staff-role.mjs list | grant <staffId> <role> | revoke <staffId> <role>'
  );
}
const path = fileURLToPath(new URL('../data/facility.sqlite', import.meta.url));
if (!existsSync(path)) throw new Error('시설 DB를 찾을 수 없습니다.');
const db = new DatabaseSync(path);
try {
  db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
  if (action === 'list') {
    console.table(
      db
        .prepare(
          'SELECT google_sub,email,role FROM staff LEFT JOIN staff_role ON staff_id=google_sub ORDER BY email,role'
        )
        .all()
    );
  } else {
    if (!db.prepare('SELECT 1 FROM staff WHERE google_sub=?').get(staffId))
      throw new Error('등록되지 않은 직원입니다.');
    if (action === 'grant') {
      const known = db
        .prepare(
          'SELECT role FROM role_permission WHERE role=? UNION SELECT required_role FROM assessment_template_item WHERE required_role=?'
        )
        .get(role, role);
      if (!known) throw new Error('정책 또는 평가 양식에 등록되지 않은 역할입니다.');
      db.prepare('INSERT OR IGNORE INTO staff_role(staff_id,role) VALUES (?,?)').run(staffId, role);
    } else {
      db.prepare('DELETE FROM staff_role WHERE staff_id=? AND role=?').run(staffId, role);
    }
    console.table(db.prepare('SELECT role FROM staff_role WHERE staff_id=? ORDER BY role').all(staffId));
  }
  db.exec('COMMIT');
} finally {
  db.close();
}
