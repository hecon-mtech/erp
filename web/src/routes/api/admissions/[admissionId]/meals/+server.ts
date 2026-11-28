import { command, query } from '#lib/server/care/http.ts';
import { id } from '#lib/server/care/input.ts';
import { listMeals, recordMeal } from '#lib/server/care/meals.ts';

export const GET = query((event) =>
  listMeals(id(event.params.admissionId), event.url.searchParams.get('date'))
);
export const POST = command(
  (event, fields, actor) => recordMeal(id(event.params.admissionId), fields, actor),
  201,
  true
);
