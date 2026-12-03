import { service, configured } from '@/lib/supabase';
import { uuid } from '@/lib/validation';
import Review from '@/components/review';

export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!configured() || !uuid.safeParse(token).success) return <Unavailable />;
  const client = service();
  const { data: link } = await client.from('qr_links').select('card_id').eq('token', token).maybeSingle();
  if (!link?.card_id) return <Unavailable />;
  const { data: card } = await client.from('nfc_cards').select('shop_id').eq('id', link.card_id).eq('active', true).maybeSingle();
  if (!card?.shop_id) return <Unavailable />;
  const { data: shop } = await client.from('shops').select('id,name,slug,color,review_url').eq('id', card.shop_id).eq('active', true).maybeSingle();
  if (!shop) return <Unavailable />;
  return <Review shop={shop} token={token} />;
}
function Unavailable() { return <main className="auth-wrap"><section className="auth-card"><h1>QR code not assigned</h1><p>Please ask the shop team to assign this code to a branch.</p></section></main>; }
