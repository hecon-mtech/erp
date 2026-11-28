import { query } from '#lib/server/care/http.ts';
import { assessmentStatus } from '#lib/server/care/assessment-status.ts';

export const GET = query(event => assessmentStatus(event.url.searchParams));
