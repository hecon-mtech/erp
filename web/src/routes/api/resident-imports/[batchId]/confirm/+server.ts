import {command} from '#lib/server/care/http.ts';
import {id} from '#lib/server/care/input.ts';
import {confirmImport} from '#lib/server/pc/imports.ts';
export const POST=command(({params},_fields,actor)=>confirmImport(id(params.batchId),actor),200,true);
