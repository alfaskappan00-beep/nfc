import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
export async function GET(request:Request){
 const q=new URL(request.url).searchParams;const client=await db();const code=q.get('code');
 if(code){const {error}=await client.auth.exchangeCodeForSession(code);if(!error)return NextResponse.redirect(new URL(q.get('next')==='/reset-password'?'/reset-password':'/',process.env.APP_URL));}
 const token=q.get('token_hash'); const type=q.get('type');
 if(token&&(type==='recovery'||type==='invite')){const {error}=await client.auth.verifyOtp({token_hash:token,type});if(!error)return NextResponse.redirect(new URL('/reset-password',process.env.APP_URL));}
 return NextResponse.redirect(new URL('/login?error=link',process.env.APP_URL));
}
