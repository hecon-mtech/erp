import * as planning from '#lib/server/care/planning.ts';
import { query } from '#lib/server/care/http.ts';

export const GET = query((event) => planning.templates());
