import * as planning from '#lib/server/care/planning.ts';
import { command } from '#lib/server/care/http.ts';
import { id } from '#lib/server/care/input.ts';

export const POST = command(
  (event, fields, actor) => planning.saveAssessment(id(event.params.assessmentId), fields, actor, true),
  200,
  true
);
