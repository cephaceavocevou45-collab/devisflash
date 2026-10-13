import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { AdminDashboard } from '@/components/AdminDashboard';
import { isAdminEmail } from '@/lib/auth-session';
import { getAuthSession } from '@/lib/auth-session';

export const metadata:Metadata={title:'Administration — DEVISFLASH',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function AdminPage(){
  const session=await getAuthSession();
  const user=session?.user;
  if(!user)redirect('/login?next=/admin');
  if(!user.emailVerified || !isAdminEmail(user.email))redirect('/dashboard');
  return <AdminDashboard/>;
}
