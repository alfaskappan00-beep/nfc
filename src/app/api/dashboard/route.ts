import { NextResponse } from 'next/server';
import { identity, service } from '@/lib/supabase';
import { dateRange } from '@/lib/validation';
import { check,failure } from '@/lib/http';
export async function GET(request:Request){try{
 const {client}=await identity(); const q=new URL(request.url).searchParams; const range=dateRange(q.get('from'),q.get('to'));
 const result=check(await client.rpc('dashboard',{p_from:range.from,p_to:range.to}));
 const qrLinks=check(await service().from('qr_links').select('token,card_id'));
 if(result.data?.cards) result.data.cards=result.data.cards.map((card:{id:string;token:string})=>({...card,token:(qrLinks.data||[]).find((link:{card_id:string})=>link.card_id===card.id)?.token||card.token}));
 const ranks=check(await client.rpc('leaderboard',{p_month:q.get('to')!.slice(0,7)+'-01'}));
 return NextResponse.json({...result.data,leaderboard:ranks.data},{headers:{'Cache-Control':'no-store'}});
}catch(e){return failure(e);}}
