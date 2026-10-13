import { count, desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { hasAdminAccess } from '@/lib/data/access';
import { db } from '@/lib/db';
import { documents, session as authSession, user } from '@/lib/db/schema';
import type { InvoiceDocument } from '@/lib/types';

export async function GET() {
  const current = await getAuthSession();
  if (!current?.user) return NextResponse.json({ error: 'Connectez-vous pour continuer.' }, { status: 401 });
  if (!hasAdminAccess(current.user)) return NextResponse.json({ error: 'Accès réservé à l’administration.' }, { status: 403 });
  try {
    const [recentDocs, allUsers, totalUsers, totalDocuments, pendingDocuments, paidDocuments, sessions] = await Promise.all([
      db.select({ id: documents.id, ownerId: documents.ownerId, payload: documents.payload, status: documents.status, isPublic: documents.isPublic, updatedAt: documents.updatedAt, ownerEmail: user.email }).from(documents).leftJoin(user, eq(documents.ownerId, user.id)).orderBy(desc(documents.updatedAt)).limit(100),
      db.select({ id: user.id, email: user.email, createdAt: user.createdAt }).from(user).orderBy(desc(user.createdAt)).limit(1000),
      db.select({ value: count() }).from(user),
      db.select({ value: count() }).from(documents),
      db.select({ value: count() }).from(documents).where(eq(documents.status, 'En attente')),
      db.select({ value: count() }).from(documents).where(eq(documents.status, 'Payé')),
      db.select({ userId: authSession.userId, createdAt: authSession.createdAt }).from(authSession).orderBy(desc(authSession.createdAt)).limit(1000),
    ]);
    const lastSignIn = new Map<string, Date>();
    for (const item of sessions) if (!lastSignIn.has(item.userId)) lastSignIn.set(item.userId, item.createdAt);
    const recentDocuments = recentDocs.map((row) => {
      const payload = row.payload as InvoiceDocument;
      return { id: row.id, ownerId: row.ownerId, ownerEmail: row.ownerEmail || 'Compte supprimé', businessName: payload.business?.name || 'Entreprise', clientName: payload.client?.name || 'Client', type: payload.type, status: row.status, isPublic: row.isPublic, amount: payload.items?.reduce((sum, line) => sum + Math.max(0, line.quantity) * Math.max(0, line.unitPrice), 0) || 0, updatedAt: row.updatedAt.toISOString() };
    });
    return NextResponse.json({ stats: { users: totalUsers[0]?.value || 0, documents: totalDocuments[0]?.value || 0, pending: pendingDocuments[0]?.value || 0, paid: paidDocuments[0]?.value || 0 }, recentUsers: allUsers.slice(0, 8).map((item) => ({ id: item.id, email: item.email, createdAt: item.createdAt.toISOString(), lastSignInAt: lastSignIn.get(item.id)?.toISOString() || null })), recentDocuments }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Impossible de charger les données administratives.' }, { status: 500 }); }
}
