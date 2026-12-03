import 'server-only';
import { NextResponse } from 'next/server';
import { createHmac } from 'node:crypto';
import { service } from './supabase';
export function originCheck(request:Request){
 const origin=request.headers.get('origin');
 if(!process.env.APP_URL||origin!==new URL(process.env.APP_URL).origin) throw new Error('Forbidden');
}
export async function rate(request:Request,bucket:string,limit=30){
 // Configure the hosting proxy to overwrite x-forwarded-for, never append untrusted client values.
 const ip=request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown';
 const key=createHmac('sha256',process.env.SUPABASE_SERVICE_ROLE_KEY!).update(bucket+':'+ip).digest('hex');
 const {data,error}=await service().rpc('consume_rate',{p_key:key,p_limit:limit,p_seconds:60});
 if(error) throw new Error('Service unavailable'); if(!data) throw new Error('Too many requests');
}
export function failure(error:unknown){
 const m=error instanceof Error?error.message:'Request failed';
 const status=m==='Unauthorized'?401:m==='Forbidden'?403:m==='Too many requests'?429:400;
 return NextResponse.json({error:m},{status});
}
export function check<T extends {error:unknown}>(r:T):T {if(r.error) throw new Error((r.error as {message?:string}).message||'Database operation failed');return r;}
