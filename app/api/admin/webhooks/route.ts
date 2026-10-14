import { NextResponse } from 'next/server';
import { adminApiErrorResponse, requireAdmin } from '@/lib/admin-access';
import { getAdminWebhookEvents } from '@/lib/data/admin';
import { isAdminDateFilter, nextPortoNovoDateStart, portoNovoDateStart } from '@/lib/admin-periods';

export const runtime = 'nodejs';
const WEBHOOK_STATUSES = ['processed', 'duplicate', 'failed', 'rejected', 'retry', 'unmatched'];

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
    const status = params.get('status') || 'all';
    const from = params.get('from') || undefined;
    const to = params.get('to') || undefined;
    const query = params.get('q')?.trim() || undefined;
    if (page === null || pageSize === null) return NextResponse.json({ error: 'Pagination invalide.' }, { status: 400 });
    if (status !== 'all' && !WEBHOOK_STATUSES.includes(status)) return NextResponse.json({ error: 'Statut webhook invalide.' }, { status: 400 });
    if ((from && !isAdminDateFilter(from)) || (to && !isAdminDateFilter(to)) || (from && to && from > to)) return NextResponse.json({ error: 'Période invalide.' }, { status: 400 });
    if (query && (query.length > 100 || /[\u0000-\u001f]/.test(query))) return NextResponse.json({ error: 'Recherche invalide.' }, { status: 400 });
    const result = await getAdminWebhookEvents({
      page,
      pageSize,
      status,
      from: from ? portoNovoDateStart(from) : undefined,
      toExclusive: to ? nextPortoNovoDateStart(to) : undefined,
      query,
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const authResponse = adminApiErrorResponse(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: 'Impossible de charger le journal des webhooks.' }, { status: 500 });
  }
}
