import {command,query} from '#lib/server/care/http.ts';
import {id,text} from '#lib/server/care/input.ts';
import {reviewMonth,closeMonth} from '#lib/server/reviews/service.ts';

export const GET=query(({url})=>reviewMonth(id(url.searchParams.get('residentId')??undefined),text(url.searchParams.get('month'),'조회 월')));
export const POST=command((_event,fields,actor)=>closeMonth(fields,actor),201,true);
