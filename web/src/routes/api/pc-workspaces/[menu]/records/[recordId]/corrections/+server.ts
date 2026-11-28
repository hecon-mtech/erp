import {command,query} from '#lib/server/care/http.ts';
import {id} from '#lib/server/care/input.ts';
import {correctRecord,corrections} from '#lib/server/pc/workspace.ts';
export const GET=query(({params})=>corrections(params.menu!,id(params.recordId)));
export const POST=command(({params},fields,actor)=>correctRecord(params.menu!,id(params.recordId),fields,actor),200,true);
