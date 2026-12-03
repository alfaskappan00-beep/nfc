import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { service } from '@/lib/supabase';
import { googleReviewUrl,uuid } from '@/lib/validation';
import { check,failure,originCheck,rate } from '@/lib/http';
export async function POST(request:Request){try{
 originCheck(request);await rate(request,'public',30);
 const v=z.object({token:uuid,action:z.enum(['tap','click'])}).parse(await request.json());
 const jar=await cookies();const key='nfc_'+v.token;const existing=jar.get(key)?.value;const session=uuid.safeParse(existing).success?existing!:randomUUID();
 const admin=service();const {data:link}=check(await admin.from('qr_links').select('card_id').eq('token',v.token).maybeSingle());
 const {data:card}=link?.card_id?check(await admin.from('nfc_cards').select('shop_id').eq('id',link.card_id).eq('active',true).maybeSingle()):{data:null};
 if(!card)throw new Error('Card unavailable');
 const {data:shop}=check(await admin.from('shops').select('review_url').eq('id',card.shop_id).eq('active',true).maybeSingle());
 if(!shop)throw new Error('Shop unavailable');
 const url=v.action==='click'?googleReviewUrl.parse(shop.review_url):undefined;
 check(await admin.rpc('record_public_event',{p_token:v.token,p_session:session,p_kind:v.action,p_rating:null,p_message:''}));
 const response=NextResponse.json({ok:true,url});response.cookies.set(key,session,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:1800,path:'/api/public'});response.headers.set('Cache-Control','no-store');return response;
}catch(e){return failure(e);}}
