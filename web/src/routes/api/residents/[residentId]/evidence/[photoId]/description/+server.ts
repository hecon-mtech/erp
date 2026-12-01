import {json} from '@sveltejs/kit';
import {photoDescription} from '#lib/server/photo-description.ts';
import type {RequestHandler} from './$types';

export const POST:RequestHandler=async ({params})=>json({
  description:await photoDescription(Number(params.residentId),params.photoId)
},{headers:{'cache-control':'no-store'}});
