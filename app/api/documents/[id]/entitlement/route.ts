import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { getOwnedEntitlementDetails, hasDocumentEntitlement } from '@/lib/data/access';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ unlocked: false });
  const entitlement = await hasDocumentEntitlement(id, session.user.id);
  if (!entitlement) return NextResponse.json({ unlocked: false });
  const details = await getOwnedEntitlementDetails(id, session.user.id, entitlement.paymentId);
  return NextResponse.json({ unlocked: true, ...details }, { headers: { 'Cache-Control': 'private, no-store' } });
}
