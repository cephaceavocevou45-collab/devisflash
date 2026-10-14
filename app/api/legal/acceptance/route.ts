import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { isTermsAccepted, recordTermsAcceptance } from '@/lib/data/access';
import { TERMS_VERSION } from '@/lib/legal';
import { sameOriginError } from '@/lib/security/origin';
import { rateLimitResponse } from '@/lib/rate-limit';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  try { return NextResponse.json({ accepted: await isTermsAccepted(session.user.id, TERMS_VERSION), version: TERMS_VERSION }); }
  catch { return NextResponse.json({ error: 'Impossible de vérifier votre acceptation.' }, { status: 503 }); }
}

export async function POST(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const limited = await rateLimitResponse(request, 'legal-acceptance', 10);
  if (limited) return limited;
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  if (body.accept !== true || body.version !== TERMS_VERSION) return NextResponse.json({ error: 'Acceptation des CGU invalide.' }, { status: 400 });
  try { await recordTermsAcceptance(session.user.id, TERMS_VERSION); return NextResponse.json({ accepted: true, version: TERMS_VERSION }); }
  catch { return NextResponse.json({ error: 'Impossible d’enregistrer votre acceptation.' }, { status: 503 }); }
}
