import type { Cookies } from '@sveltejs/kit';
import { sessionStaff } from './db.ts';

export const testCookie = 'mtech_test_session';

export function authenticatedStaff(cookies: Cookies) {
  return (
    sessionStaff(cookies.get('session')) ??
    (import.meta.env.DEV ? sessionStaff(cookies.get(testCookie), true) : null)
  );
}

export function staffEmail(cookies: Cookies) {
  return authenticatedStaff(cookies)?.email ?? null;
}
