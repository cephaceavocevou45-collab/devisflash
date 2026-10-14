import { NextResponse } from 'next/server';
import { adminApiErrorResponse, requireAdmin } from '@/lib/admin-access';
import { getAdminUsers } from '@/lib/data/admin';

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
    const query = params.get('q')?.trim() || undefined;
    if (page === null || pageSize === null) return NextResponse.json({ error: 'Pagination invalide.' }, { status: 400 });
    if (query && (query.length > 100 || /[\u0000-\u001f]/.test(query))) return NextResponse.json({ error: 'Recherche invalide.' }, { status: 400 });
    const result = await getAdminUsers({ page, pageSize, query });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const authResponse = adminApiErrorResponse(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: 'Impossible de charger les utilisateurs.' }, { status: 500 });
  }
}
