import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { identity, service } from '@/lib/supabase';
import { callback, exchange, storeRefreshToken } from '@/lib/google';
import { check } from '@/lib/http';
import { validateOAuthState } from '@/lib/google-oauth-state';
export async function GET(request: Request) {
  const jar = await cookies();
  const saved = jar.get('google_state')?.value;
  jar.delete({ name: 'google_state', path: '/api/google/callback' });
  try {
    const { user } = await identity(true);
    const query = new URL(request.url).searchParams;
    const callbackUrl=callback();
    if(new URL(request.url).origin!==new URL(callbackUrl).origin) throw new Error('Invalid callback origin');
    const state = validateOAuthState(saved,query.get('state'),user.id);
    if (!query.get('code') || query.has('error')) throw new Error('Google authorization was not completed');
    const branch = check(await service().from('shops').select('id,active').eq('id', state.shop_id).single()).data;
    if (!branch?.active) throw new Error('Branch unavailable');
    const tokens = await exchange({ grant_type: 'authorization_code', code: query.get('code')!, redirect_uri: callbackUrl });
    const admin=service();
    const existing=check(await admin.from('google_credentials').select('encrypted_refresh_token').eq('shop_id',state.shop_id).maybeSingle()).data;
    let affected=[state.shop_id];
    if(tokens.refresh_token) affected=await storeRefreshToken(state.shop_id,tokens.refresh_token,existing?.encrypted_refresh_token);
    else if(!existing) throw new Error('Google did not return offline access. Reconnect and approve offline access.');
    check(await admin.from('google_business_profiles').update({connected:false,connection_status:'disconnected'}).in('shop_id',affected));
    check(await admin.from('audit_logs').insert({shop_id:state.shop_id,actor_id:user.id,action:'google_oauth_connected',entity:'google_business_account',entity_id:state.shop_id}));
    return NextResponse.redirect(new URL('/?google=connected', callback()));
  } catch { return NextResponse.redirect(new URL('/?google=failed', callback())); }
}
