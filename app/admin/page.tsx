import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { AdminDashboard } from '@/components/AdminDashboard';
import { isVerifiedAdmin } from '@/lib/admin';
import { getSupabaseServer } from '@/lib/supabase/server';

export const metadata:Metadata={title:'Administration — DEVISFLASH',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function AdminPage(){
  const supabase=await getSupabaseServer();
  if(!supabase)redirect('/login?setup=required');
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)redirect('/login?next=/admin');
  if(!isVerifiedAdmin(user))redirect('/dashboard');
  return <AdminDashboard/>;
}
