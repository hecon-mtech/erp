import { error, redirect } from '@sveltejs/kit';
import { endSession, startSession, testStaffSubject } from '#lib/server/db.ts';
import type { Actions, PageServerLoad } from './$types';

import { staffEmail, testCookie } from '#lib/server/staff-session.ts';

const dev = import.meta.env.DEV;


export const load: PageServerLoad = ({ cookies }) => ({
  testLoginEnabled: dev,
  email: staffEmail(cookies)
});

export const actions: Actions = {
  testLogin: ({ cookies, url }) => {
    if (!dev) error(404);
    endSession(cookies.get(testCookie));
    cookies.set(testCookie, startSession(testStaffSubject, 'staff@example.test'), {
      path: '/', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: 8 * 3600
    });
    redirect(303, '/');
  },
  logout: ({ cookies }) => {
    for (const name of ['session', testCookie]) {
      endSession(cookies.get(name));
      cookies.delete(name, { path: '/' });
    }
    redirect(303, '/');
  }
};
