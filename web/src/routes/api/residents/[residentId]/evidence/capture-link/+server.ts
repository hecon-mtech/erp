import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { authorize } from '#lib/server/care/access.ts';
import type { RequestHandler } from './$types';

export const GET:RequestHandler = event => {
  authorize(event);
  const residentId = Number(event.params.residentId);
  const resident = db().prepare('SELECT name FROM resident WHERE id=?').get(residentId);
  if (!resident) error(404, '등록된 수급자를 찾을 수 없습니다.');
  return json({residentId, name:resident.name, qrPath:'/api/residents/'+residentId+'/evidence/qr'}, {headers:{'cache-control':'no-store'}});
};
