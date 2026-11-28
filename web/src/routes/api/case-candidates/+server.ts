import { query } from '#lib/server/care/http.ts';
import { db } from '#lib/server/db.ts';
import { caseCandidates } from '#lib/server/pc/case-candidates.ts';
export const GET=query(({url})=>caseCandidates(db(),url.searchParams));
