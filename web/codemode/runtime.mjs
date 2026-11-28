import { executeWithTransport } from './engine.mjs';
export { search } from './engine.mjs';

const base = new URL(process.env.MTECH_URL || 'http://localhost:5173');
const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
if (!local && base.protocol !== 'https:') throw new Error('원격 연결에는 HTTPS가 필요합니다.');
let cookie = process.env.MTECH_SESSION ? 'session=' + process.env.MTECH_SESSION : '';
async function credentials() {
  if (cookie || !local || process.env.MTECH_TEST_LOGIN !== '1') return cookie;
  const response = await fetch(new URL('/?/testLogin', base), {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
    headers: {
      origin: base.origin,
      accept: 'text/html',
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: ''
  });
  const entry = response.headers.getSetCookie().find((value) => value.startsWith('mtech_test_session='));
  if (entry) cookie = entry.split(';')[0];
  return cookie;
}
export function execute(code) {
  return executeWithTransport(code, async (path, init) => {
    const response = await fetch(new URL(path, base), {
      ...init,
      headers: { ...init.headers, cookie: await credentials(), origin: base.origin }
    });
    if (response.status === 401 && local && !process.env.MTECH_SESSION) cookie = '';
    return response;
  });
}
