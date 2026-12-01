import {createHmac,randomBytes} from 'node:crypto';
import {GetObjectCommand,ListObjectsV2Command,S3Client} from '@aws-sdk/client-s3';
import {error} from '@sveltejs/kit';
import {db} from './db.ts';
import {permissionSet} from './pc/access.ts';
import {mobileCaptureQr} from './mobile-capture.ts';

const bucket=process.env.MTECH_S3_BUCKET || 'mtech-demo-057654277804-ap-northeast-2-an';
const s3=new S3Client({
  region:process.env.MTECH_S3_REGION || 'ap-northeast-2',
  profile:process.env.MTECH_S3_PROFILE,
  credentials:process.env.MTECH_S3_ACCESS_KEY_ID ? {
    accessKeyId:process.env.MTECH_S3_ACCESS_KEY_ID,
    secretAccessKey:process.env.MTECH_S3_SECRET_ACCESS_KEY || '',
    sessionToken:process.env.MTECH_S3_SESSION_TOKEN || undefined
  } : undefined
});
const owner='057654277804';
function facility(){
  const id=process.env.MTECH_FACILITY_ID;
  if(!id || !/^[a-z0-9-]{1,42}$/.test(id))error(503,'시설 식별자를 설정하세요.');
  return id+(process.env.MTECH_DEMO_DATABASE?'-demo':'');
}
const photoPattern=/^(document|condition|other)\/(\d{4}-\d{2}-\d{2})\/([a-f0-9]{64})\.(jpeg|png)$/;
export async function evidenceProfile(residentId:number,actor:string){
  const resident=db().prepare('SELECT id AS residentId,name,birth_date AS birthDate FROM resident WHERE id=?').get(residentId);
  if(!resident)error(404,'등록된 수급자를 찾을 수 없습니다.');
  const stays=db().prepare(`SELECT id AS admissionId,date(admitted_at,'unixepoch','+9 hours') admittedOn,
    date(discharged_at,'unixepoch','+9 hours') dischargedOn,
    CAST(julianday(date(coalesce(discharged_at,unixepoch()),'unixepoch','+9 hours'))-
    julianday(date(admitted_at,'unixepoch','+9 hours')) AS INTEGER)+1 days
    FROM admission WHERE resident_id=? AND admitted_at<=unixepoch() ORDER BY admitted_at DESC`).all(residentId);
  const path='/api/residents/'+residentId+'/evidence';
  const gallery=await listEvidencePhotos(residentId);
  return {...resident,stays,...gallery,qrPath:permissionSet(actor).has('evidence.capture')?path+'/qr':null};
}
async function listEvidencePhotos(residentId:number){
  const path='/api/residents/'+residentId+'/evidence';
  const photos:{id:string;src:string;createdAt:number;kind?:string;date?:string}[]=db().prepare('SELECT photo_id AS id,created_at AS createdAt FROM resident_photo WHERE resident_id=? AND ready=1 ORDER BY created_at DESC,rowid DESC').all(residentId)
    .map(row=>({id:String(row.id),createdAt:Number(row.createdAt),src:path+'/'+row.id}));
  let photoError='';
  const prefix='evidence/'+facility()+'/'+residentId+'/';
  try{
    let cursor:string|undefined;
    do{
      const page=await s3.send(new ListObjectsV2Command({Bucket:bucket,ExpectedBucketOwner:owner,Prefix:prefix,ContinuationToken:cursor}));
      for(const item of page.Contents??[]){
        const relative=item.Key?.slice(prefix.length)??'';
        const match=photoPattern.exec(relative);
        if(!match)continue;
        const id=Buffer.from(relative).toString('base64url');
        photos.push({id,src:path+'/'+id,kind:match[1],date:match[2],createdAt:Math.floor((item.LastModified?.getTime()??0)/1000)});
      }
      cursor=page.NextContinuationToken;
    }while(cursor);
  }catch(e){console.error('S3 ListObjectsV2',e instanceof Error?e.name:'unknown');photoError='S3 사진 목록을 불러오지 못했습니다.';}
  photos.sort((a,b)=>(b.date??new Date(b.createdAt*1000).toISOString().slice(0,10)).localeCompare(a.date??new Date(a.createdAt*1000).toISOString().slice(0,10)) || b.createdAt-a.createdAt);
  return {photos,photoError};
}
export async function evidenceGallery(residentId:number){
  const resident=db().prepare('SELECT name FROM resident WHERE id=?').get(residentId);
  if(!resident)error(404,'등록된 수급자를 찾을 수 없습니다.');
  return {residentId,name:resident.name,...await listEvidencePhotos(residentId)};
}
export async function issueQr(residentId:number,actor:string,url:URL){
  if(!db().prepare('SELECT 1 FROM resident WHERE id=?').get(residentId))error(404,'수급자가 없습니다.');
  const secret=process.env.MTECH_CAPTURE_SECRET;
  if(!secret || secret.length<32)error(503,'촬영 QR 서명 설정을 확인하세요.');
  const payload=[facility(),residentId,Math.floor(Date.now()/1000)+600,randomBytes(12).toString('base64url')].join('.');
  const token=payload+'.'+createHmac('sha256',secret).update(payload).digest('base64url');
  const qr=await mobileCaptureQr(url,token);
  if(!qr)error(503,'모바일 서버 주소를 설정해 주세요.');
  db().prepare('DELETE FROM capture_grant WHERE expires_at<=unixepoch()').run();
  db().prepare('INSERT INTO capture_grant VALUES(?,?,?,unixepoch()+600)').run(createHmac('sha256',secret).update(token).digest('hex'),residentId,actor);
  return Buffer.from(qr.slice(qr.indexOf(',')+1),'base64');
}
export async function readPhoto(residentId:number,id:string){
  const relative=Buffer.from(id,'base64url').toString();
  const match=photoPattern.exec(relative);
  const row=match ? {object_key:'evidence/'+facility()+'/'+residentId+'/'+relative,mime:'image/'+match[4]} : db().prepare('SELECT object_key,mime FROM resident_photo WHERE resident_id=? AND photo_id=? AND ready=1').get(residentId,id);
  if(!row)error(404,'이 수급자의 등록 사진을 찾을 수 없습니다.');
  try{
    const file=await s3.send(new GetObjectCommand({Bucket:bucket,ExpectedBucketOwner:owner,Key:String(row.object_key)}));
    return new Response(file.Body!.transformToWebStream(),{headers:{'content-type':String(row.mime),'x-photo-caption':file.Metadata?.caption??'','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch(e){if(e instanceof Error && e.name==='NoSuchKey')error(404,'사진을 찾을 수 없습니다.');error(502,'S3 사진을 불러오지 못했습니다.');}
}
