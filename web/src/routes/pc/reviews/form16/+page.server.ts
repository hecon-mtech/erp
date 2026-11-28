import {error,redirect} from '@sveltejs/kit';
import {authenticatedStaff} from '#lib/server/staff-session.ts';
import {mapForm16,form16Version,type Form16Snapshot} from '#lib/pc/form16.ts';
import type {PageServerLoad} from './$types';

export const load:PageServerLoad=async({fetch,url,cookies,setHeaders})=>{
  if(!authenticatedStaff(cookies))redirect(303,'/');
  setHeaders({'cache-control':'no-store'});
  const reportId=url.searchParams.get('reportId');
  if(!reportId||!/^\d+$/.test(reportId))error(400,'보관본을 선택해 주세요.');
  const response=await fetch('/api/care-review/archive?'+new URLSearchParams({reportId}));
  const body=await response.json();
  if(!response.ok)error(response.status,body.error.message);
  const snapshot:Form16Snapshot=body.snapshot;
  if(snapshot.form16Version && snapshot.form16Version!==form16Version)error(422,'이 보관본의 서식 버전을 확인해 주세요.');
  return {reportId,snapshot,version:body.version as number,pages:mapForm16(snapshot)};
};
