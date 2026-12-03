import { NextResponse } from 'next/server';
import { z } from 'zod';
import { identity, service } from '@/lib/supabase';
import { callback, disconnectGoogle, googleConfigured, listLocations, runReviewSync } from '@/lib/google';
import { createOAuthState } from '@/lib/google-oauth-state';
import { check, failure, originCheck, rate } from '@/lib/http';
const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('connect'), shop_id: z.string().uuid() }),
  z.object({ action: z.literal('locations'), source_shop: z.string().uuid() }),
  z.object({ action: z.literal('map'), source_shop: z.string().uuid(), shop_id: z.string().uuid(), location_name: z.string().regex(/^accounts\/[0-9]+\/locations\/[0-9]+$/) }),
  z.object({ action: z.literal('unmap'), shop_id: z.string().uuid() }),
  z.object({ action: z.literal('sync'), shop_id: z.string().uuid(), request_id: z.string().uuid() }),
  z.object({ action: z.literal('disconnect'), source_shop: z.string().uuid() })
]);
export async function GET() {
  try {
    await identity(true);
    const admin = service();
    const sources = check(await admin.from('google_credentials').select('shop_id')).data;
    const profiles = check(await admin.from('google_business_profiles').select('shop_id,location_name,connected,last_synced_at,connection_status')).data;
    const syncs = check(await admin.from('google_sync_runs').select('id,shop_id,status,started_at,finished_at,total_reviews,average_rating,error_code').order('started_at',{ascending:false}).limit(40)).data;
    return NextResponse.json({ configured: googleConfigured(), sources, profiles, syncs, callback: callback() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    originCheck(request);
    const { user } = await identity(true);
    await rate(request, 'google-management', 12);
    const value = input.parse(await request.json());
    if (!googleConfigured()) throw new Error('Configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_TOKEN_ENCRYPTION_KEY first');
    const admin = service();
    if (value.action === 'connect') {
      const branch = check(await admin.from('shops').select('id,active').eq('id', value.shop_id).single()).data;
      if (!branch?.active) throw new Error('Branch unavailable');
      const savedState=createOAuthState(user.id,value.shop_id);
      const query = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: callback(), response_type: 'code', scope: 'https://www.googleapis.com/auth/business.manage', access_type: 'offline', prompt: 'consent', state:savedState.state });
      const response = NextResponse.json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?' + query });
      response.cookies.set('google_state', JSON.stringify(savedState), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/api/google/callback' });
      return response;
    }
    if (value.action === 'locations') return NextResponse.json({ locations: await listLocations(value.source_shop) });
    if (value.action === 'map') {
      const locations = await listLocations(value.source_shop);
      if (!locations.some(location => location.name === value.location_name)) throw new Error('This location is not accessible to the connected account');
      check(await admin.rpc('map_google_location',{p_source:value.source_shop,p_shop:value.shop_id,p_location:value.location_name}));
      check(await admin.from('audit_logs').insert({shop_id:value.shop_id,actor_id:user.id,action:'google_location_mapped',entity:'google_business_profile',entity_id:value.location_name}));
    }
    if (value.action === 'unmap') {
      const before=check(await admin.from('google_business_profiles').select('location_name').eq('shop_id',value.shop_id).single()).data;
      if(!before) throw new Error('This branch has no Google location match.');
      check(await admin.from('google_business_profiles').update({connected:false,connection_status:'unmapped'}).eq('shop_id',value.shop_id));
      check(await admin.from('audit_logs').insert({shop_id:value.shop_id,actor_id:user.id,action:'google_location_unmapped',entity:'google_business_profile',entity_id:before.location_name}));
    }
    if (value.action === 'sync') return NextResponse.json({ ok: true, aggregate: await runReviewSync(admin,value.shop_id,user.id,value.request_id) }, { headers: { 'Cache-Control': 'no-store' } });
    if (value.action === 'disconnect') await disconnectGoogle(value.source_shop,user.id);
    return NextResponse.json({ ok: true });
  } catch (error) { return failure(error); }
}

