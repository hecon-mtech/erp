import * as planning from '#lib/server/care/planning.ts';
import { installForm } from '#lib/server/care/form-install.ts';
import { command, query } from '#lib/server/care/http.ts';

export const GET = query((event) => planning.templates());

export const POST = command((_event,fields,actor) => installForm(fields,actor),201,true);
