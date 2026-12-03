import { service,configured } from '@/lib/supabase';
import { uuid } from '@/lib/validation';
import Review from '@/components/review';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{card?:string}>}){
 const {slug}=await params;const {card}=await searchParams;
 if(!configured()||!uuid.safeParse(card).success)return <Unavailable/>;
 const client=service();const {data:link}=await client.from('qr_links').select('card_id').eq('token',card!).maybeSingle();
 if(!link?.card_id)return <Unavailable/>;
 const {data:nfc}=await client.from('nfc_cards').select('shop_id').eq('id',link.card_id).eq('active',true).maybeSingle();
 if(!nfc?.shop_id)return <Unavailable/>;
 const {data:shop}=await client.from('shops').select('id,name,slug,color,review_url').eq('id',nfc.shop_id).eq('active',true).maybeSingle();
 if(!shop)return <Unavailable/>;
 return <Review shop={shop} token={card!}/>;
}
function Unavailable(){return <main className="auth-wrap"><section className="auth-card"><h1>This card is unavailable</h1><p>Please ask the shop team for its current review link.</p></section></main>;}
