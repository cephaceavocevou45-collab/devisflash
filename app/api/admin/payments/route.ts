import { NextResponse } from 'next/server';
import { adminApiErrorResponse, requireAdmin } from '@/lib/admin-access';
import { getAdminPayments, type AdminPaymentStatus } from '@/lib/data/admin';
import { isAdminDateFilter, nextPortoNovoDateStart, portoNovoDateStart } from '@/lib/admin-periods';

export const runtime = 'nodejs';

function positiveInteger(value: string | null, fallback: number, max: number) {
  if (!value) return fallback;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : null;
}

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const page = positiveInteger(params.get('page'), 1, 1_000_000);
    const pageSize = positiveInteger(params.get('pageSize'), 20, 50);
    const statusParam = params.get('status') || 'all';
    const fromParam = params.get('from') || undefined;
    const toParam = params.get('to') || undefined;
    const query = params.get('q')?.trim() || undefined;
    if (page === null || pageSize === null) return NextResponse.json({ error: 'Pagination invalide.' }, { status: 400 });
    if (!['all', 'pending', 'success', 'failed'].includes(statusParam)) return NextResponse.json({ error: 'Statut de paiement invalide.' }, { status: 400 });
    if ((fromParam && !isAdminDateFilter(fromParam)) || (toParam && !isAdminDateFilter(toParam)) || (fromParam && toParam && fromParam > toParam)) {
      return NextResponse.json({ error: 'Période invalide.' }, { status: 400 });
    }
    if (query && (query.length > 100 || /[\u0000-\u001f]/.test(query))) return NextResponse.json({ error: 'Recherche invalide.' }, { status: 400 });
    const result = await getAdminPayments({
      page,
      pageSize,
      status: statusParam as AdminPaymentStatus | 'all',
      from: fromParam ? portoNovoDateStart(fromParam) : undefined,
      toExclusive: toParam ? nextPortoNovoDateStart(toParam) : undefined,
      query,
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const authResponse = adminApiErrorResponse(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: 'Impossible de charger les paiements.' }, { status: 500 });
  }
}
