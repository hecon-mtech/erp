import * as planning from '#lib/server/care/planning.ts';
import { command, query } from '#lib/server/care/http.ts';
import { id } from '#lib/server/care/input.ts';

export const GET = query((event) => planning.assessment(id(event.params.assessmentId)));

export const PATCH = command(
  (event, fields, actor) => planning.saveAssessment(id(event.params.assessmentId), fields, actor, false),
  200,
  true
);
