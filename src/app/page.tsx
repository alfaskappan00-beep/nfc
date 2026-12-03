import { configured,identity } from '@/lib/supabase';
import { redirect } from 'next/navigation';
import Dashboard from '@/components/dashboard';
export const dynamic='force-dynamic';
export default async function Home(){
 if(!configured())return <Dashboard profile={null} setup/>;
 let profile;try{profile=(await identity()).profile;}catch{redirect('/login');}
 return <Dashboard profile={profile}/>;
}
