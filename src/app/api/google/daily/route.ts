import { NextResponse } from 'next/server';
import { identity } from '@/lib/supabase';
import { check, failure } from '@/lib/http';
import { dateRange } from '@/lib/validation';

const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export async function GET(request: Request) {
  try {
    const { client } = await identity();
    const today = todayInIndia();
    const requested = new URL(request.url).searchParams.get('date') || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requested) || requested > today) throw new Error('Choose a valid date up to today.');
    const range = dateRange(requested, requested);
    const data = check(await client.rpc('dashboard', { p_from: range.from, p_to: range.to })).data;
    const snapshots = (data?.snapshots || []) as { shop_id: string; total_reviews: number; average_rating: number | null; source: string; created_at: string }[];
    const reviews = ((data?.shops || []) as { id: string; review_baseline: number | null }[]).map(shop => {
      const latest = snapshots.filter(item => item.shop_id === shop.id && item.source === 'google_api').sort((a, b) => a.created_at.localeCompare(b.created_at)).at(-1);
      return {
        shop_id: shop.id,
        new_reviews: !latest || shop.review_baseline === null ? null : Math.max(0, Number(latest.total_reviews) - Number(shop.review_baseline)),
        total_reviews: latest?.total_reviews ?? null,
        average_rating: latest?.average_rating ?? null,
        synced_at: latest?.created_at ?? null
      };
    });
    return NextResponse.json({ day: requested, reviews }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
