import * as oidc from 'openid-client';
import { redirect } from '@sveltejs/kit';
import { provider } from '#lib/server/google.ts';
import { env } from 'node:process';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = async ({ cookies, url }) => {
  const config = await provider();
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  cookies.set('login',JSON.stringify({ verifier,state,nonce }),{path:'/auth/callback',maxAge:300,httpOnly:true,sameSite:'lax',secure:url.protocol==='https:'});
  redirect(303,oidc.buildAuthorizationUrl(config,{redirect_uri:env.GOOGLE_REDIRECT_URI!,scope:'openid email',response_type:'code',state,nonce,code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'}).href);
};
