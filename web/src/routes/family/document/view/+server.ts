import {json,type RequestHandler} from '@sveltejs/kit';
import {openDocument} from '#lib/server/pc/family-shares.ts';
import {CareError} from '#lib/server/care/input.ts';
export const POST:RequestHandler=async({request,url})=>{
  const headers={'cache-control':'no-store','referrer-policy':'no-referrer'};
  if(request.headers.get('origin')!==url.origin || request.headers.get('content-type')?.split(';')[0]!=='application/json')
    return json({message:'시설의 문서 열람 화면에서 확인해 주세요.'},{status:403,headers});
  const fields=await request.json().catch(()=>null);
  if(!fields || typeof fields!=='object' || Array.isArray(fields))return json({message:'입력을 확인해 주세요.'},{status:400,headers});
  try{return json(openDocument(fields),{headers});}
  catch(e){if(e instanceof CareError)return json({message:e.message},{status:e.status,headers});throw e;}
};
