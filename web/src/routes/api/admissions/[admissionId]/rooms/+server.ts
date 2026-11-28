import { command } from '#lib/server/care/http.ts';
import { moveRoom } from '#lib/server/care/service.ts';
import { id } from '#lib/server/care/input.ts';

export const POST = command((event, fields) => moveRoom(id(event.params.admissionId), fields));
