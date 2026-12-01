import {authorize} from '#lib/server/care/access.ts';
import {issueQr} from '#lib/server/evidence.ts';
import type {RequestHandler} from './$types';
export const GET:RequestHandler=async e=>new Response(new Uint8Array(await issueQr(Number(e.params.residentId),authorize(e).staff.id,e.url)),{headers:{'content-type':'image/png','cache-control':'private, no-store'}});
