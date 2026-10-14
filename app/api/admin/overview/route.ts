import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { getAdminOverviewData, hasAdminAccess } from '@/lib/data/access';

export const runtime = 'nodejs';

export async function GET() {
  const current = await getAuthSession();
  if (!current?.user) return NextResponse.json({ error: 'Connectez-vous pour continuer.' }, { status: 401 });
  if (!hasAdminAccess(current.user)) return NextResponse.json({ error: 'Accès réservé à l’administration.' }, { status: 403 });
  try {
    const overview = await getAdminOverviewData();
    return NextResponse.json(overview, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Impossible de charger les données administratives.' }, { status: 500 }); }
}
