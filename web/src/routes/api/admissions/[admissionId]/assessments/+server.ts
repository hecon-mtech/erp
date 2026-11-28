import * as planning from '#lib/server/care/planning.ts';
import { command, query } from '#lib/server/care/http.ts';
import { id } from '#lib/server/care/input.ts';

export const GET = query((event) =>
  planning.assessments(id(event.params.admissionId), event.url.searchParams.get('type'))
);

export const POST = command(
  (event, fields, actor) => planning.createAssessment(id(event.params.admissionId), fields, actor),
  201,
  true
);
