import { json, type RequestHandler } from '@sveltejs/kit';
import { query } from '#lib/server/care/http.ts';
import { CareError,id,invalid } from '#lib/server/care/input.ts';
import { groupedComparison,legacyComparison } from '#lib/server/care/meal-comparison.ts';

export const GET=query(({url})=>{
  const args=Object.fromEntries(url.searchParams);
  return legacyComparison({...args,residentId:args.residentId===undefined?undefined:id(args.residentId)});
});

export const POST:RequestHandler=async event=>{
  const headers={'cache-control':'no-store'};
  try{
    const origin=event.request.headers.get('origin');
    if(origin && origin!==event.url.origin)throw new CareError(403,'origin_denied','다른 출처의 요청입니다.');
    if(event.request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new CareError(415,'json_required','JSON 본문이 필요합니다.');
    const args=await event.request.json().catch(()=>invalid('JSON'));
    if(!args||typeof args!=='object'||Array.isArray(args))invalid('arguments');
    const legacy=['name','meal','date','residentId'].some(k=>k in args);
    if(legacy && ('groups' in args || 'view' in args || 'page' in args))invalid('혼합 조회 조건');
    return json(legacy?legacyComparison(args):groupedComparison(args),{headers});
  }catch(e){
    if(!(e instanceof CareError))throw e;
    return json({error:{code:e.code,message:e.message}},{status:e.status,headers});
  }
};
