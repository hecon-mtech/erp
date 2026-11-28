import {mealWriteAccess} from './meal-actual.ts';
import { json, type RequestEvent, type RequestHandler } from '@sveltejs/kit';
import { db } from '../db.ts';
import { createHash } from 'node:crypto';
import {administrativeWriteAccess} from '../pc/admin-access.ts';
import {requirePermission} from './permissions.ts';
import { authorize } from './access.ts';
import { authorizeAssessment } from './planning.ts';
import { CareError, instant, invalid } from './input.ts';

function response(body: unknown, status: number) {
  return json(body, { status, headers: { 'cache-control': 'no-store' } });
}

function endpoint(handle: (event: RequestEvent) => Response | Promise<Response>): RequestHandler {
  return async (event) => {
    try {
      return await handle(event);
    } catch (error) {
      if (error instanceof CareError)
        return response({ error: { code: error.code, message: error.message } }, error.status);
      throw error;
    }
  };
}

export function query(read: (event: RequestEvent, at: number) => unknown) {
  return endpoint((event) => {
    const value = event.url.searchParams.get('at');
    return response(
      read(event, value === null ? Math.floor(Date.now() / 1000) : instant(value, 'at')),
      200
    );
  });
}

export function command(
  write: (event: RequestEvent, fields: Record<string, unknown>, actor: string) => unknown,
  status = 201,
  requireReceipt = false
) {
  return endpoint(async (event) => {
    const origin = event.request.headers.get('origin');
    if (origin && origin !== event.url.origin)
      throw new CareError(403, 'origin_denied', '다른 출처의 요청입니다.');
    if (event.request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
      throw new CareError(415, 'json_required', 'JSON 요청 본문이 필요합니다.');
    const fields = await event.request.json().catch(() => invalid('JSON'));
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) invalid('JSON');
    const key = fields.requestId;
    if (
      (requireReceipt || key !== undefined) &&
      (typeof key !== 'string' || !key.trim() || key.length > 200)
    )
      invalid('requestId');
    const store = db();
    store.exec('BEGIN IMMEDIATE');
    try {
      const access = authorize(event);
      const actor = access.staff.id;
      mealWriteAccess(access.operation,fields,actor);
      if(access.operation==='workspace.record') administrativeWriteAccess(event.params.menu,fields.values,actor);
      if(access.operation==='workspace.record' && fields.performer!=null && fields.performer!==actor)
        requirePermission(actor,'care.proxy');
      if(access.operation==='review.confirmDay' && fields.exceptionReason)
        requirePermission(actor,'month_review.write');
      authorizeAssessment(access.operation, event.params.assessmentId, fields, actor);
      const operation = event.request.method + ' ' + event.url.pathname;
      const hash = createHash('sha256')
        .update(
          JSON.stringify(fields, (_key, value) => {
            if (!value || Array.isArray(value) || typeof value !== 'object') return value;
            return Object.fromEntries(
              Object.keys(value)
                .sort()
                .map((k) => [k, value[k]])
            );
          })
        )
        .digest('hex');
      const receipt =
        typeof key === 'string' &&
        store.prepare('SELECT * FROM command_receipt WHERE actor_id=? AND request_id=?').get(actor, key);
      if (receipt && (receipt.operation !== operation || receipt.payload_hash !== hash))
        throw new CareError(409, 'request_conflict', '같은 요청 ID의 내용이 달라졌습니다.');
      const result = receipt ? JSON.parse(String(receipt.response_json)) : write(event, fields, actor);
      if (typeof key === 'string' && !receipt)
        store
          .prepare('INSERT INTO command_receipt VALUES (?,?,?,?,?)')
          .run(actor, key, operation, hash, JSON.stringify(result));
      store.exec('COMMIT');
      return response(result, status);
    } catch (error) {
      store.exec('ROLLBACK');
      throw error;
    }
  });
}
