import { NextResponse } from 'next/server';
import { adminApiErrorResponse, requireAdmin } from '@/lib/admin-access';
import { getAdminOverviewData } from '@/lib/data/access';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const overview = await getAdminOverviewData();
    return NextResponse.json(overview, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const authResponse = adminApiErrorResponse(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: 'Impossible de charger les données administratives.' }, { status: 500 });
  }
}
