import { randomUUID, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { runReviewSync } from '@/lib/google';
import { check, failure } from '@/lib/http';
import { service } from '@/lib/supabase';

export const maxDuration = 240;

export async function GET(request: Request) {
  try {
    const expected = process.env.CRON_SECRET || process.env.GOOGLE_BUSINESS_SYNC_SECRET || '';
    const authorization = request.headers.get('authorization') || '';
    const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!expected || supplied.length !== expected.length || !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) throw new Error('Unauthorized');

    const admin = service();
    const lockToken = randomUUID();
    const acquired = check(await admin.rpc('acquire_google_sync_lock', { p_token: lockToken }));
    if (!acquired.data) return NextResponse.json({ ok: false, error: 'A Google sync is already running.' }, { status: 409 });
    try {
      const profiles = check(await admin.from('google_business_profiles').select('shop_id').eq('connected', true)).data || [];
      const results = [];
      for (const item of profiles as { shop_id: string }[]) {
        try {
          results.push({ shop_id: item.shop_id, ok: true, ...await runReviewSync(admin, item.shop_id, null, randomUUID()) });
        } catch {
          results.push({ shop_id: item.shop_id, ok: false, error: 'Google sync failed. Check connection and API access.' });
        }
      }
      return NextResponse.json({ ok: true, results }, { headers: { 'Cache-Control': 'no-store' } });
    } finally {
      check(await admin.rpc('release_google_sync_lock', { p_token: lockToken }));
    }
  } catch (error) { return failure(error); }
}
