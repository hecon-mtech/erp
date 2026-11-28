import {command,query} from '#lib/server/care/http.ts';
import {id} from '#lib/server/care/input.ts';
import {archivedReport,acknowledgeDelivery} from '#lib/server/reviews/service.ts';

export const GET=query(({url})=>archivedReport(id(url.searchParams.get('reportId')??undefined)));
export const POST=command((_event,fields,actor)=>acknowledgeDelivery(fields,actor),201,true);
