import {query,command} from '#lib/server/care/http.ts';
import {batchOptions,recordBatch} from '#lib/server/care/meal-batch.ts';
export const GET=query(({url})=>batchOptions(url.searchParams.get('date'),url.searchParams.get('meal')));
export const POST=command((_event,f,actor)=>recordBatch(f,actor),201,true);
