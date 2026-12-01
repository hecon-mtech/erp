import {error} from '@sveltejs/kit';
export function POST(){error(410,'모바일 서버에서 촬영 QR을 사용하세요.');}
export const GET=POST;
