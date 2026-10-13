import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { getAuthSession } from '@/lib/auth-session';
import { db } from '@/lib/db';
import { documentPayments, documents } from '@/lib/db/schema';
import { hasDocumentEntitlement } from '@/lib/data/access';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ unlocked: false });
  const entitlement = await hasDocumentEntitlement(id, session.user.id);
  if (!entitlement) return NextResponse.json({ unlocked: false });
  const [document] = await db.select({ status: documents.status }).from(documents)
    .where(and(eq(documents.id, id), eq(documents.ownerId, session.user.id))).limit(1);
  const [payment] = await db.select({ receiptNumber: documentPayments.receiptNumber }).from(documentPayments)
    .where(and(eq(documentPayments.id, entitlement.paymentId), eq(documentPayments.ownerId, session.user.id))).limit(1);
  return NextResponse.json({ unlocked: true, status: document?.status ?? 'En attente', receiptNumber: payment?.receiptNumber ?? null }, { headers: { 'Cache-Control': 'private, no-store' } });
}
