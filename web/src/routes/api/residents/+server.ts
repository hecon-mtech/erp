import { query, command } from '#lib/server/care/http.ts';
import { residents, register } from '#lib/server/care/service.ts';

export const GET = query((event, at) => residents(at));
export const POST = command((event, fields) => register(fields));
