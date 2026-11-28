import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
let connection: DatabaseSync;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export function db() {
  if (!connection) {
    mkdirSync('data', { recursive: true, mode: 0o700 });
    const store = new DatabaseSync((import.meta.env?.DEV && process.env.MTECH_DEMO_DATABASE) || 'data/facility.sqlite');
    try {
      store.exec(readFileSync('database/template.sql', 'utf8'));
      if (import.meta.env?.DEV) store.exec(readFileSync('database/training-templates.sql', 'utf8'));
      connection = store;
    } catch (error) {
      store.close();
      throw error;
    }
  }
  return connection;
}
export function startSession(subject: string, email: string) {
  const token = randomBytes(32).toString('hex');
  const store = db();
  store.exec('BEGIN IMMEDIATE');
  try {
    const created = store
      .prepare('INSERT OR IGNORE INTO staff(google_sub,email) VALUES (?,?)')
      .run(subject, email);
    if (!created.changes)
      store.prepare('UPDATE staff SET email=? WHERE google_sub=?').run(email, subject);
    if (created.changes && import.meta.env?.DEV && subject === testStaffSubject) {
      const add = store.prepare('INSERT INTO staff_role(staff_id,role) VALUES (?,?)');
      for (const role of ['care_worker', 'plan_manager', 'admissions_clerk']) add.run(subject, role);
    }
    if (import.meta.env.DEV && subject === testStaffSubject) {
      const first = store.prepare('INSERT OR IGNORE INTO local_demo_setup(staff_id) VALUES (?)').run(subject);
      if (first.changes)
        store.prepare('INSERT OR IGNORE INTO staff_role(staff_id,role) VALUES (?,?)').run(subject,'pc_demo');
    }
    store
      .prepare('INSERT INTO session VALUES (?,?,?)')
      .run(digest(token), subject, Date.now() + 8 * 3600_000);
    store.exec('COMMIT');
  } catch (error) {
    store.exec('ROLLBACK');
    throw error;
  }
  return token;
}
export const testStaffSubject = 'local:test-staff';
export function sessionStaff(token?: string, testSession = false) {
  if (!token) return null;
  const row = db()
    .prepare(
      'SELECT google_sub AS id,email FROM staff JOIN session ON google_sub=staff_sub WHERE token_hash=? AND expires_at>? AND (staff_sub=?)=?'
    )
    .get(digest(token), Date.now(), testStaffSubject, Number(testSession));
  return row ? { id: String(row.id), email: String(row.email) } : null;
}
export function sessionEmail(token?: string, testSession = false) {
  return sessionStaff(token, testSession)?.email ?? null;
}
export function endSession(token?: string) {
  if (token) db().prepare('DELETE FROM session WHERE token_hash=?').run(digest(token));
}
