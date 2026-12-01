import {json} from '@sveltejs/kit';
import {evidenceGallery} from '#lib/server/evidence.ts';
import type {RequestHandler} from './$types';
// The API hook authorizes the catalogued care.read operation.
export const GET:RequestHandler=async ({params})=>json(await evidenceGallery(Number(params.residentId)),{headers:{'cache-control':'no-store'}});
