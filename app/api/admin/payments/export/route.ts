import { NextResponse } from 'next/server';
import { adminApiErrorResponse, requireAdmin } from '@/lib/admin-access';
import { getAdminPaymentsForExport, type AdminPaymentStatus } from '@/lib/data/admin';
import { isAdminDateFilter, nextPortoNovoDateStart, portoNovoDateStart } from '@/lib/admin-periods';
import { toCsv } from '@/lib/csv';
import { sameOriginError } from '@/lib/security/origin';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const statusParam = params.get('status') || 'all';
    const fromParam = params.get('from') || undefined;
    const toParam = params.get('to') || undefined;
    const query = params.get('q')?.trim() || undefined;
    if (!['all', 'pending', 'success', 'failed'].includes(statusParam)) return NextResponse.json({ error: 'Statut de paiement invalide.' }, { status: 400 });
    if ((fromParam && !isAdminDateFilter(fromParam)) || (toParam && !isAdminDateFilter(toParam)) || (fromParam && toParam && fromParam > toParam)) return NextResponse.json({ error: 'Période invalide.' }, { status: 400 });
    if (query && (query.length > 100 || /[\u0000-\u001f]/.test(query))) return NextResponse.json({ error: 'Recherche invalide.' }, { status: 400 });
    const rows = await getAdminPaymentsForExport({
      page: 1,
      pageSize: 5000,
      status: statusParam as AdminPaymentStatus | 'all',
      from: fromParam ? portoNovoDateStart(fromParam) : undefined,
      toExclusive: toParam ? nextPortoNovoDateStart(toParam) : undefined,
      query,
      ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
      userAgent: request.headers.get('user-agent'),
    });
    const csv = toCsv(
      ['Transaction KKiaPay', 'Référence partenaire', 'Document', 'E-mail propriétaire', 'Statut', 'Type', 'Montant', 'Devise', 'Créé le', 'Payé le'],
      rows.map((row) => [row.transactionId, row.partnerId, row.documentId, row.ownerEmail, row.status, row.kind, row.amount, row.currency, row.createdAt, row.performedAt]),
    );
    return new NextResponse(`\uFEFF${csv}`, { headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="devisflash-paiements.csv"',
      'Cache-Control': 'private, no-store',
    } });
  } catch (error) {
    const authResponse = adminApiErrorResponse(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: 'Impossible d’exporter les paiements.' }, { status: 500 });
  }
}
