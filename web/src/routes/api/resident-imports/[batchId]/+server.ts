import {query} from '#lib/server/care/http.ts';
import {id} from '#lib/server/care/input.ts';
import {getImport} from '#lib/server/pc/imports.ts';
export const GET=query(({params})=>getImport(id(params.batchId)));
