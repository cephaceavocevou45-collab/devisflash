import { NextResponse } from 'next/server';
import { encryptMerchantKeys, type MerchantKeys } from '@/lib/payments';
import { getAuthSession } from '@/lib/auth-session';
import { getOwnedMerchantAccount, saveOwnedMerchantAccount } from '@/lib/data/access';
import { rateLimitResponse } from '@/lib/rate-limit';
import { sameOriginError } from '@/lib/security/origin';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  try {
    const account = await getOwnedMerchantAccount(session.user.id);
    return NextResponse.json({ configured: Boolean(account), sandbox: account?.sandbox ?? true, updatedAt: account?.updatedAt.toISOString() ?? null, webhookUrl: new URL('/api/webhooks/kkiapay', request.url).toString() }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Stockage sécurisé indisponible.' }, { status: 503 }); }
}

export async function PUT(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  const session = await getAuthSession();
  if (!session?.user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const limited = await rateLimitResponse(request, 'merchant-account-update', 5);
  if (limited) return limited;
  const parsed = await request.json().catch(() => ({}));
  const body = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  if (typeof body.publicKey !== 'string' || body.publicKey.trim().length < 8
    || typeof body.privateKey !== 'string' || body.privateKey.trim().length < 8
    || typeof body.secretKey !== 'string' || body.secretKey.trim().length < 8
    || typeof body.webhookSecret !== 'string' || body.webhookSecret.trim().length < 16
    || typeof body.sandbox !== 'boolean') return NextResponse.json({ error: 'Renseignez vos clés KKiaPay, un secret webhook d’au moins 16 caractères et le mode de compte.' }, { status: 400 });
  try {
    const keys: MerchantKeys = { publicKey: body.publicKey.trim(), privateKey: body.privateKey.trim(), secretKey: body.secretKey.trim(), webhookSecret: (body.webhookSecret as string).trim(), sandbox: body.sandbox as boolean };
    await saveOwnedMerchantAccount(session.user.id, encryptMerchantKeys(keys), keys.sandbox);
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: 'Le chiffrement des clés ou le stockage n’est pas configuré côté serveur.' }, { status: 503 }); }
}
