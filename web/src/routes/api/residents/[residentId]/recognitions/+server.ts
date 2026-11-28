import { command } from '#lib/server/care/http.ts';
import { changeGrade } from '#lib/server/care/service.ts';
import { id } from '#lib/server/care/input.ts';

export const POST = command((event, fields) => changeGrade(id(event.params.residentId), fields));
