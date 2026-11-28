import * as planning from '#lib/server/care/planning.ts';
import { command, query } from '#lib/server/care/http.ts';
import { id } from '#lib/server/care/input.ts';

export const GET = query((event) => planning.plan(id(event.params.planVersionId)));

export const PATCH = command(
  (event, fields, actor) => planning.editPlan(id(event.params.planVersionId), fields, actor),
  200,
  true
);
