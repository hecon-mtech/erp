import {error} from '@sveltejs/kit';
import {db} from '#lib/server/db.ts';
import {publicFacility} from '#lib/server/pc/facility-publication.ts';
import type {PageServerLoad} from './$types';
export const load:PageServerLoad=({setHeaders})=>{
  setHeaders({'cache-control':'no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex'});
  const page=publicFacility(db());
  if(!page) error(404,'공개된 기관 안내가 없습니다.');
  return {page};
};
