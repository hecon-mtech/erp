import { command } from '#lib/server/care/http.ts';
import { id } from '#lib/server/care/input.ts';
import { returnFromOuting } from '#lib/server/care/outings.ts';

export const POST = command(({params}, fields, actor) => returnFromOuting(id(params.outingId), fields, actor), 200, true);
