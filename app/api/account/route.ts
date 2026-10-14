import { NextResponse } from 'next/server';
import { getAuthSession, isAdminEmail } from '@/lib/auth-session';

export const runtime = 'nodejs';

export async function GET() {
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'Authentification non configurée.' }, { status: 503 });
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  return NextResponse.json({ user: { id: session.user.id, email: session.user.email, name: session.user.name, isAdmin: session.user.emailVerified && isAdminEmail(session.user.email) } });
}
