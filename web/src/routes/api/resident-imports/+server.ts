import {command} from '#lib/server/care/http.ts';
import {previewImport} from '#lib/server/pc/imports.ts';
export const POST=command((_event,fields,actor)=>previewImport(fields,actor),201,true);
