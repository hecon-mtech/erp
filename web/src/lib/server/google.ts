import * as oidc from 'openid-client';
import { env } from 'node:process';
import { error } from '@sveltejs/kit';
export async function provider() {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI)
    error(503, 'Google 로그인 설정이 필요합니다.');
  return oidc.discovery(new URL('https://accounts.google.com'),env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET);
}
