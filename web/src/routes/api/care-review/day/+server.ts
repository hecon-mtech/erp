import {command,query} from '#lib/server/care/http.ts';
import {id,day} from '#lib/server/care/input.ts';
import {reviewDay,confirmDay} from '#lib/server/reviews/service.ts';

export const GET=query(({url})=>reviewDay(id(url.searchParams.get('residentId')??undefined),day(url.searchParams.get('date'),'업무일')));
export const POST=command((_event,fields,actor)=>confirmDay(fields,actor),201,true);
