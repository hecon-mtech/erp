import { json, type RequestHandler } from '@sveltejs/kit';
import { executeWithTransport } from '../../../../../codemode/engine.mjs';

export const POST: RequestHandler = async (event) => {
  const reply = (value: unknown, status: number) =>
    json(value, { status, headers: { 'cache-control': 'no-store' } });
  const origin = event.request.headers.get('origin');
  if (origin && origin !== event.url.origin)
    return reply({ error: { code: 'origin_denied', message: '다른 출처의 요청입니다.' } }, 403);
  if (event.request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
    return reply({ error: { code: 'json_required', message: 'JSON 요청 본문이 필요합니다.' } }, 415);
  const input = await event.request.json().catch(() => null);
  if (typeof input?.code !== 'string' || !input.code.trim() || input.code.length > 16000)
    return reply({ error: { code: 'invalid_code', message: '실행할 코드를 확인해 주세요.' } }, 400);
  let status = 200;
  try {
    const result = await executeWithTransport(input.code, async (path, init) => {
      // The engine supplies only catalog paths. event.fetch carries the current request's cookies.
      const response = await event.fetch(path, {
        ...init,
        headers: { ...init.headers, origin: event.url.origin }
      });
      if (response.status === 401 || response.status === 403) status = response.status;
      return response;
    });
    return reply(result, status);
  } catch {
    return reply(
      { error: { code: 'execution_failed', message: '실행 코드와 반환값을 확인해 주세요.' } },
      400
    );
  }
};
