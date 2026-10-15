import { redirect } from 'next/navigation';
import { createElement } from 'react';
import { getAuthSession } from '@/lib/auth-session';
import { InvoiceEditor } from '@/components/InvoiceEditor';
export default async function CreatePage(){
  const session = await getAuthSession();
  if (!session?.user) redirect('/signup?next=%2Fcreate');
  if (!session.user.emailVerified) redirect('/login?next=%2Fcreate');
  return createElement(InvoiceEditor);
}
