import {command,query} from '#lib/server/care/http.ts';
import {listRecords,saveRecord} from '#lib/server/pc/workspace.ts';
export const GET=query(({params,url})=>listRecords(params.menu!,url.searchParams));
export const POST=command(({params},fields,actor)=>saveRecord(params.menu!,fields,actor),201,true);
