import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
export const configured=()=>!!(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
export async function db(){
 if(!configured()) throw new Error('Supabase is not configured');
 const jar=await cookies();
 return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{
  cookieOptions:{path:'/',sameSite:'lax',maxAge:400*24*60*60,secure:process.env.NODE_ENV==='production'},
  cookies:{getAll:()=>jar.getAll(),setAll:items=>{try{items.forEach(({name,value,options})=>jar.set(name,value,options));}catch{/* Server component: refreshed on route requests. */}}}
 });
}
export function service(){
 if(!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Server configuration incomplete');
 return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
}
export async function identity(admin=false){
 const client=await db(); const {data:{user}}=await client.auth.getUser();
 if(!user) throw new Error('Unauthorized');
 const {data:profile}=await client.from('users').select('*').eq('id',user.id).single();
 if(!profile?.active||(admin&&profile.role!=='super_admin')) throw new Error('Forbidden');
 return {client,user,profile};
}

