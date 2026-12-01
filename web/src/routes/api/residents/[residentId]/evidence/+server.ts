import {json} from '@sveltejs/kit';
import {authorize} from '#lib/server/care/access.ts';
import {evidenceProfile} from '#lib/server/evidence.ts';
import type {RequestHandler} from './$types';
export const GET:RequestHandler=async e=>json(await evidenceProfile(Number(e.params.residentId),authorize(e).staff.id),{headers:{'cache-control':'no-store'}});
