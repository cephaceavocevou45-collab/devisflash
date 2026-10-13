import { NextResponse } from 'next/server';
import { encryptMerchantKeys, type MerchantKeys } from '@/lib/payments';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getSupabaseServer } from '@/lib/supabase/server';
import { rateLimitResponse } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  const session = await getSupabaseServer();
  if (!session) return NextResponse.json({ error: 'Compte indisponible.' }, { status: 503 });
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: 'Stockage sécurisé non configuré.' }, { status: 503 });
  const { data } = await admin.from('merchant_payment_accounts').select('sandbox,updated_at').eq('owner_id', user.id).maybeSingle();
  return NextResponse.json({ configured: Boolean(data), sandbox: data?.sandbox ?? true, updatedAt: data?.updated_at ?? null, webhookUrl: new URL('/api/webhooks/kkiapay', request.url).toString() });
}

export async function PUT(request: Request) {
  const session = await getSupabaseServer();
  if (!session) return NextResponse.json({ error: 'Compte indisponible.' }, { status: 503 });
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const limited = await rateLimitResponse(request, 'merchant-account-update', 5);
  if (limited) return limited;
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: 'Stockage sécurisé non configuré.' }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  if (![body.publicKey, body.privateKey, body.secretKey].every((key) => typeof key === 'string' && key.trim().length >= 8)
    || typeof body.webhookSecret !== 'string' || body.webhookSecret.trim().length < 16
    || typeof body.sandbox !== 'boolean') return NextResponse.json({ error: 'Renseignez vos clés KKiaPay, un secret webhook d’au moins 16 caractères et le mode de compte.' }, { status: 400 });
  try {
    const keys: MerchantKeys = { publicKey: body.publicKey.trim(), privateKey: body.privateKey.trim(), secretKey: body.secretKey.trim(), webhookSecret: body.webhookSecret.trim(), sandbox: body.sandbox };
    const encrypted_keys = encryptMerchantKeys(keys);
    const { error } = await admin.from('merchant_payment_accounts').upsert({ owner_id: user.id, encrypted_keys, sandbox: keys.sandbox, updated_at: new Date().toISOString() }, { onConflict: 'owner_id' });
    if (error) return NextResponse.json({ error: 'Impossible de sauvegarder vos paramètres de paiement.' }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Le chiffrement des clés n’est pas configuré côté serveur.' }, { status: 503 });
  }
}
