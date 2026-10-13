import { redirect } from 'next/navigation';
import { getAuthSession } from '@/lib/auth-session';
import MerchantSettings from '@/components/MerchantSettings';

export const dynamic = 'force-dynamic';

export default async function PaymentSettingsPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/login?next=/settings/paiements');
  return <MerchantSettings />;
}
