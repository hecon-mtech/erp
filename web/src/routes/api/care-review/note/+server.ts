import {json,type RequestHandler} from '@sveltejs/kit';
import {CareError,day,id} from '#lib/server/care/input.ts';
import {reviewDay} from '#lib/server/reviews/service.ts';
import {noteFacts,suggestLayout} from '#lib/server/reviews/notes.ts';
export const GET:RequestHandler=async({url})=>{
  const headers={'cache-control':'no-store'};
  try{
    const daily=reviewDay(id(url.searchParams.get('residentId')??undefined),day(url.searchParams.get('date'),'업무일'));
    return json({...await suggestLayout(noteFacts(daily.source),url.searchParams.get('layout')==='ai'),fingerprint:daily.fingerprint},{headers});
  }catch(e){
    if(e instanceof CareError)return json({error:{code:e.code,message:e.message}},{status:e.status,headers});
    throw e;
  }
};
