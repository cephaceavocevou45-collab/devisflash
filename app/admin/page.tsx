import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { AdminDashboard } from '@/components/AdminDashboard';
import { AdminAccessError, requireAdmin } from '@/lib/admin-access';

export const metadata:Metadata={title:'Administration — DEVISFLASH',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function AdminPage(){
  try {
    await requireAdmin(new Request(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost/admin', { headers: await headers() }));
  } catch (error) {
    if (error instanceof AdminAccessError && !error.authenticated) redirect('/login?next=/admin');
    if (error instanceof AdminAccessError) redirect('/dashboard');
    throw error;
  }
  return <AdminDashboard/>;
}
