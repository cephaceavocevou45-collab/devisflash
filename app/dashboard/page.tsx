import { Dashboard } from '@/components/Dashboard';
import { getAuthSession } from '@/lib/auth-session';
import { redirect } from 'next/navigation';
export default async function DashboardPage(){
  const session=await getAuthSession();
  if(!session?.user) redirect('/login?next=/dashboard');
  return <Dashboard/>;
}
