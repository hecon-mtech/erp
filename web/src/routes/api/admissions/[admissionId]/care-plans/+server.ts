import * as planning from '#lib/server/care/planning.ts';
import { command } from '#lib/server/care/http.ts';
import { id } from '#lib/server/care/input.ts';

export const POST = command(
  (event, fields, actor) => planning.createPlan(id(event.params.admissionId), fields, actor),
  201,
  true
);
