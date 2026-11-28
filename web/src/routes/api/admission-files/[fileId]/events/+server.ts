import {command} from '#lib/server/care/http.ts';
import {id} from '#lib/server/care/input.ts';
import {advanceFile} from '#lib/server/care/admission-files.ts';
export const POST=command(({params},f,actor)=>advanceFile(id(params.fileId),f,actor),200,true);
