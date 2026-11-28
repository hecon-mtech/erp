import * as planning from '#lib/server/care/planning.ts';
import { query } from '#lib/server/care/http.ts';
import { id } from '#lib/server/care/input.ts';

export const GET = query((event) =>
  planning.effective(id(event.params.admissionId), event.url.searchParams.get('date') ?? '')
);
