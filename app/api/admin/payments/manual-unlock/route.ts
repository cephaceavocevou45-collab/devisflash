import { NextResponse } from 'next/server';
import { adminApiErrorResponse, requireAdmin } from '@/lib/admin-access';
import { getAdminUnlockIntent, manuallyUnlockPayment } from '@/lib/data/admin';
import { getPlatformMerchant, verifyKkiapay } from '@/lib/payments';
import { sameOriginError } from '@/lib/security/origin';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  try {
    await requireAdmin(request);
    const body = await request.json().catch(() => null) as { paymentId?: unknown; transactionId?: unknown; reason?: unknown } | null;
    if (!body || typeof body.paymentId !== 'string' || typeof body.transactionId !== 'string' || typeof body.reason !== 'string') {
      return NextResponse.json({ error: 'Paiement, transaction et motif sont obligatoires.' }, { status: 400 });
    }
    const transactionId = body.transactionId.trim();
    const reason = body.reason.trim();
    if (transactionId.length < 1 || transactionId.length > 150) return NextResponse.json({ error: 'Identifiant KKiaPay invalide.' }, { status: 400 });
    if (reason.length < 20 || reason.length > 1000) return NextResponse.json({ error: 'Le motif doit contenir entre 20 et 1 000 caractères.' }, { status: 400 });
    const intent = await getAdminUnlockIntent(body.paymentId);
    if (!intent || intent.kind !== 'creator_unlock') return NextResponse.json({ error: 'Paiement de déblocage introuvable.' }, { status: 404 });
    const merchant = getPlatformMerchant();
    if (!merchant) return NextResponse.json({ error: 'La vérification KKiaPay n’est pas configurée.' }, { status: 503 });

    let verified;
    try { verified = await verifyKkiapay(merchant, transactionId); }
    catch { return NextResponse.json({ error: 'Vérification impossible auprès de KKiaPay.' }, { status: 502 }); }
    if (verified.status !== 'SUCCESS' || verified.transactionId !== transactionId || verified.amount !== intent.amount || verified.partnerId !== intent.partnerId) {
      return NextResponse.json({ error: 'KKiaPay n’a pas confirmé cette transaction pour le montant et le paiement attendus.' }, { status: 402 });
    }

    const result = await manuallyUnlockPayment({
      paymentId: intent.id, transactionId, amount: verified.amount, partnerId: verified.partnerId,
      performedAt: verified.performedAt, method: verified.method, reason,
      ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
      userAgent: request.headers.get('user-agent'),
    });
    if (result.kind === 'unlocked' || result.kind === 'duplicate') return NextResponse.json({ ok: true, status: result.kind, documentId: result.documentId });
    if (result.kind === 'transaction_used') return NextResponse.json({ error: 'Cette transaction KKiaPay est déjà liée à un autre paiement.' }, { status: 409 });
    if (result.kind === 'changed') return NextResponse.json({ error: 'Le paiement ou le document a changé. Actualisez la liste avant de réessayer.' }, { status: 409 });
    if (result.kind === 'missing') return NextResponse.json({ error: 'Paiement ou document introuvable.' }, { status: 404 });
    return NextResponse.json({ error: 'Motif invalide.' }, { status: 400 });
  } catch (error) {
    const authResponse = adminApiErrorResponse(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: 'Impossible de vérifier et débloquer ce document.' }, { status: 500 });
  }
}
