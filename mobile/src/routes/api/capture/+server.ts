import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { error, json } from '@sveltejs/kit';
import type {RequestHandler} from './$types';

const bucket=process.env.MTECH_S3_BUCKET || 'mtech-demo-057654277804-ap-northeast-2-an';
const client=new S3Client({
  region:process.env.MTECH_S3_REGION || 'ap-northeast-2',
  profile:process.env.MTECH_S3_PROFILE,
  credentials:process.env.MTECH_S3_ACCESS_KEY_ID ? {
    accessKeyId:process.env.MTECH_S3_ACCESS_KEY_ID,
    secretAccessKey:process.env.MTECH_S3_SECRET_ACCESS_KEY || '',
    sessionToken:process.env.MTECH_S3_SESSION_TOKEN || undefined
  } : undefined
});
const owner='057654277804';
let state:DatabaseSync;
function ledger(){
  if(!state){
    const path=process.env.MTECH_CAPTURE_DB || 'data/capture.sqlite';
    mkdirSync(dirname(path),{recursive:true});
    state=new DatabaseSync(path);
    state.exec('CREATE TABLE IF NOT EXISTS capture(grant_id TEXT, request_id TEXT, object_key TEXT, checksum TEXT, expires INTEGER, ready INTEGER DEFAULT 0, PRIMARY KEY(grant_id,request_id))');
  }
  return state;
}
function grant(request:Request){
  const secret=process.env.MTECH_CAPTURE_SECRET;
  if(!secret || secret.length<32)error(503,'촬영 서버 설정을 확인하세요.');
  const token=request.headers.get('authorization')?.match(/^Bearer ([a-z0-9-]{1,48})\.(\d{1,15})\.(\d{10})\.([\w-]{16})\.([\w-]{43})$/);
  if(!token)error(403,'PC에서 촬영 QR을 다시 발급해 주세요.');
  const [,facility,id,expiry,nonce,signature]=token;
  const payload=[facility,id,expiry,nonce].join('.');
  const expected=createHmac('sha256',secret).update(payload).digest('base64url');
  if(!timingSafeEqual(Buffer.from(signature),Buffer.from(expected)) || Number(expiry)<=Date.now()/1000)error(403,'촬영 QR이 만료되었거나 유효하지 않습니다.');
  return {facility,residentId:Number(id),expiry:Number(expiry),nonce};
}
export const GET:RequestHandler=({request})=>json({residentId:grant(request).residentId},{headers:{'cache-control':'no-store'}});
export const POST:RequestHandler=async ({request})=>{
  const {facility,residentId,expiry,nonce}=grant(request);
  const id=request.headers.get('idempotency-key') || '';
  const kind=request.headers.get('x-photo-kind') || 'other';
  const date=request.headers.get('x-capture-date') ?? new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  if(!/^[\w-]{16,64}$/.test(id) || !['document','condition','other'].includes(kind) || !/^\d{4}-\d\d-\d\d$/.test(date) || new Date(Date.parse(date)||0).toISOString().slice(0,10)!==date)error(400,'사진 종류와 날짜를 확인하세요.');
  const body=Buffer.from(await request.arrayBuffer());
  if(body.length>8*1024*1024)error(413,'사진은 8MB까지 등록할 수 있습니다.');
  const ext=body.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))?'jpeg':body.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'png':null;
  if(!ext)error(415,'JPEG 또는 PNG 사진을 선택해 주세요.');
  let caption:string;
  try{caption=decodeURIComponent(request.headers.get('x-photo-caption')??'').trim();}
  catch{error(400,'사진 설명을 확인하세요.');}
  if(caption.length>120)error(400,'사진 설명은 120자까지 입력할 수 있습니다.');
  const hash=createHash('sha256').update(body);
  if(caption)hash.update('\0'+caption);
  const checksum=hash.digest('hex');
  const photoId=createHash('sha256').update(nonce+'.'+id).digest('hex');
  const key=['evidence',facility,residentId,kind,date,photoId+'.'+ext].join('/');
  const db=ledger();
  db.prepare('DELETE FROM capture WHERE expires<=unixepoch()').run();
  db.prepare('INSERT OR IGNORE INTO capture(grant_id, request_id, object_key, checksum, expires) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM capture WHERE grant_id=?)<20').run(nonce,id,key,checksum,expiry,nonce);
  const row=db.prepare('SELECT * FROM capture WHERE grant_id=? AND request_id=?').get(nonce,id);
  if(!row)error(429,'QR 한 장당 사진 20장까지 등록할 수 있습니다.');
  if(row.checksum!==checksum || row.object_key!==key)error(409,'같은 요청 번호의 사진 또는 분류가 변경되었습니다.');
  if(!row.ready){
    try{await client.send(new PutObjectCommand({Bucket:bucket,ExpectedBucketOwner:owner,Key:key,ContentType:'image/'+ext,Metadata:caption?{caption:encodeURIComponent(caption)}:undefined,Body:body}));}
    catch(e){console.error('S3 PutObject',e instanceof Error?e.name:'unknown');error(502,'S3에 사진을 저장할 수 없습니다.');}
    db.prepare('UPDATE capture SET ready=1 WHERE grant_id=? AND request_id=?').run(nonce,id);
  }
  return json({photoId,residentId},{status:201});
};
