import { json } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { authorize } from '#lib/server/care/access.ts';
import { CareError } from '#lib/server/care/input.ts';

export const handle: Handle = async ({ event, resolve }) => {
  if (event.route.id?.startsWith('/api/') || event.url.pathname.startsWith('/api/')) {
    try {
      authorize(event);
    } catch (error) {
      if (!(error instanceof CareError)) throw error;
      return json(
        { error: { code: error.code, message: error.message } },
        {
          status: error.status,
          headers: { 'cache-control': 'no-store' }
        }
      );
    }
  }
  return resolve(event);
};
