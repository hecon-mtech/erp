import { command, query } from '#lib/server/care/http.ts';
import { depart, outings } from '#lib/server/care/outings.ts';

export const GET = query(({url}) => outings(url.searchParams.get('date')));
export const POST = command((_event, fields, actor) => depart(fields, actor), 201, true);
