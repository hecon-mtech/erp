import {query,command} from '#lib/server/care/http.ts';
import {id} from '#lib/server/care/input.ts';
import {residentFiles,startFile} from '#lib/server/care/admission-files.ts';
export const GET=query(({params})=>residentFiles(id(params.residentId)));
export const POST=command(({params},f,actor)=>startFile(id(params.residentId),f,actor),201,true);
