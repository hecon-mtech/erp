import {command} from '#lib/server/care/http.ts';
import {issueShare} from '#lib/server/pc/family-shares.ts';
export const POST=command((_event,fields,actor)=>issueShare(fields,actor),201,true);
