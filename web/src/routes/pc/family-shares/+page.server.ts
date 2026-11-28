import {error,redirect} from '@sveltejs/kit';
import type {PageServerLoad} from './$types';
import {db} from '#lib/server/db.ts';
import {permissionSet} from '#lib/server/pc/access.ts';
import {authenticatedStaff} from '#lib/server/staff-session.ts';

export const load:PageServerLoad=({cookies,setHeaders})=>{
  const actor=authenticatedStaff(cookies);
  if(!actor)redirect(303,'/');
  const permissions=permissionSet(actor.id);
  if(!permissions.has('pc.family.write') || !permissions.has('month_review.write'))error(403,'문서 공개 권한이 필요합니다.');
  setHeaders({'cache-control':'no-store','referrer-policy':'no-referrer'});
  const store=db();
  const grants=store.prepare(`WITH links AS (SELECT p.*,row_number() OVER (PARTITION BY resident_id,values_json->>'account'
    ORDER BY record_date DESC,id DESC) AS rank FROM pc_record p WHERE menu_code='10-6' AND record_date<=date('now','+9 hours'))
    SELECT l.id,resident_id,r.name,values_json->>'account' AS account,values_json->>'scope' AS scope FROM links l
    JOIN resident r ON r.id=l.resident_id WHERE rank=1 AND values_json->>'status'='승인'
      AND values_json->>'scope' IN ('월간 제공일','월간 제공일 및 식사 제공 내역') ORDER BY r.name,l.id`).all()
    .map(r=>({id:Number(r.id),residentId:Number(r.resident_id),label:r.name+' · '+r.account,scope:String(r.scope)}));
  const reports=store.prepare('SELECT id,resident_id,month,version FROM care_month_report ORDER BY month DESC,version DESC').all()
    .map(r=>({id:Number(r.id),residentId:Number(r.resident_id),label:r.month+' · '+r.version+'차'}));
  const shares=store.prepare(`SELECT s.id,s.account,r.name,m.month,m.version,s.scope,s.expires_at,s.revoked_at
    FROM family_document_share s JOIN resident r ON r.id=s.resident_id JOIN care_month_report m ON m.id=s.report_id ORDER BY s.id DESC`).all()
    .map(r=>({id:Number(r.id),label:r.name+' · '+r.account+' · '+r.month+' · '+r.version+'차',
      expiry:new Date((Number(r.expires_at)-1+32400)*1000).toISOString().slice(0,10),revoked:r.revoked_at!==null}));
  return {grants,reports,shares};
};
