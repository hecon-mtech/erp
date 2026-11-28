import {command} from '#lib/server/care/http.ts';
import {id} from '#lib/server/care/input.ts';
import {revokeShare} from '#lib/server/pc/family-shares.ts';
export const POST=command((event,fields,actor)=>revokeShare(id(event.params.shareId),fields,actor),200,true);
