import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { runReviewSync } from '@/lib/google';
import { check, failure, originCheck, rate } from '@/lib/http';
import { identity, service } from '@/lib/supabase';

export const maxDuration = 240;

export async function POST(request: Request) {
  try {
    originCheck(request);
    const { user } = await identity(true);
    await rate(request, 'google-sync-now', 3);
    const admin = service();
    const profiles = check(await admin.from('google_business_profiles').select('shop_id').eq('connected', true)).data || [];
    const results: { shop_id: string; ok: boolean; totalReviewCount?: number; averageRating?: number | null; error?: string }[] = [];
    for (const profile of profiles as { shop_id: string }[]) {
      try {
        const aggregate = await runReviewSync(admin, profile.shop_id, user.id, randomUUID());
        results.push({ shop_id: profile.shop_id, ok: true, totalReviewCount: aggregate.totalReviewCount, averageRating: aggregate.averageRating ?? null });
      } catch {
        results.push({ shop_id: profile.shop_id, ok: false, error: 'Sync failed. Check the Google connection and Business Profile API access.' });
      }
    }
    return NextResponse.json({ results }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
