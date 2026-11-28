import { query } from '#lib/server/care/http.ts';
import { residents } from '#lib/server/care/service.ts';
import { id } from '#lib/server/care/input.ts';

export const GET = query((event, at) => residents(at, id(event.params.residentId)).residents[0]);
