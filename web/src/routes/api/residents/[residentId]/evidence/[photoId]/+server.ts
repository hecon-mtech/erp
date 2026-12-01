import {readPhoto} from '#lib/server/evidence.ts';
import type {RequestHandler} from './$types';
export const GET:RequestHandler=e=>readPhoto(Number(e.params.residentId),e.params.photoId);
