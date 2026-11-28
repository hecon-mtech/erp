import { command } from '#lib/server/care/http.ts';
import { discharge } from '#lib/server/care/service.ts';
import { id } from '#lib/server/care/input.ts';

export const POST = command((event, fields) => discharge(id(event.params.admissionId), fields), 200);
