import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getSupabaseServer } from '@/lib/supabase/server';
import { configuredDocumentPrice, getPlatformMerchant, verifyKkiapay } from '@/lib/payments';
import { rateLimitResponse } from '@/lib/rate-limit';
import { TERMS_VERSION } from '@/lib/legal';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  const session = await getSupabaseServer();
  if (!session) return NextResponse.json({ error: 'Le service de compte n’est pas configuré.' }, { status: 503 });
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Connectez-vous pour acheter un export.' }, { status: 401 });
  const limited = await rateLimitResponse(request, 'creator-payment-intent', 5);
  if (limited) return limited;
  const admin = getSupabaseAdmin();
  const price = configuredDocumentPrice();
  const merchant = getPlatformMerchant();
  if (!admin || !price || !merchant) return NextResponse.json({ error: 'Le paiement DEVISFLASH n’est pas encore configuré. Contactez le support.' }, { status: 503 });
  const { id } = await request.json().catch(() => ({}));
  if (typeof id !== 'string') return NextResponse.json({ error: 'Document invalide.' }, { status: 400 });
  const [document, entitlement] = await Promise.all([
    admin.from('documents').select('id,owner_id,is_public').eq('id', id).eq('owner_id', user.id).maybeSingle(),
    admin.from('document_entitlements').select('document_id,payment_id').eq('document_id', id).eq('owner_id', user.id).maybeSingle(),
  ]);
  if (document.error || !document.data) return NextResponse.json({ error: 'Enregistrez d’abord votre brouillon dans votre compte.' }, { status: 404 });
  const { data: acceptedTerms, error: termsError } = await admin.from('legal_acceptances').select('user_id').eq('user_id', user.id).eq('terms_version', TERMS_VERSION).maybeSingle();
  if (termsError) return NextResponse.json({ error: 'Impossible de vérifier les CGU.' }, { status: 503 });
  if (!acceptedTerms) return NextResponse.json({ error: 'Veuillez accepter les conditions générales avant votre premier paiement.', code: 'TERMS_ACCEPTANCE_REQUIRED' }, { status: 428 });
  if (entitlement.data) {
    const { data: payment } = await admin.from('document_payments').select('receipt_number').eq('id', entitlement.data.payment_id).maybeSingle();
    return NextResponse.json({ unlocked: true, documentId: id, receiptNumber: payment?.receipt_number ?? null });
  }
  const fresh = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const previous = await admin.from('document_payments').select('id,partner_id,amount').eq('document_id', id).eq('owner_id', user.id).eq('kind', 'creator_unlock').eq('status', 'pending').gte('created_at', fresh).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const intent = previous.data ?? { id: randomUUID(), partner_id: randomUUID(), amount: price };
  if (!previous.data) {
    const { error } = await admin.from('document_payments').insert({ id: intent.id, document_id: id, owner_id: user.id, kind: 'creator_unlock', amount: price, partner_id: intent.partner_id });
    if (error) return NextResponse.json({ error: 'Impossible de préparer le paiement.' }, { status: 500 });
  }
  return NextResponse.json({ unlocked: false, documentId: id, intentId: intent.id, partnerId: intent.partner_id, amount: intent.amount, currency: 'XOF', publicKey: merchant.publicKey, sandbox: merchant.sandbox });
}

export async function PUT(request: Request) {
  const session = await getSupabaseServer();
  if (!session) return NextResponse.json({ error: 'Service indisponible.' }, { status: 503 });
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const limited = await rateLimitResponse(request, 'creator-payment-confirm', 10);
  if (limited) return limited;
  const admin = getSupabaseAdmin();
  const merchant = getPlatformMerchant();
  if (!admin || !merchant) return NextResponse.json({ error: 'Paiement non configuré.' }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  if (typeof body.intentId !== 'string' || typeof body.transactionId !== 'string' || body.transactionId.length > 150) return NextResponse.json({ error: 'Référence de transaction invalide.' }, { status: 400 });
  const { data: payment } = await admin.from('document_payments').select('*').eq('id', body.intentId).eq('owner_id', user.id).eq('kind', 'creator_unlock').maybeSingle();
  if (!payment) return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
  const { data: already } = await admin.from('document_entitlements').select('document_id').eq('document_id', payment.document_id).eq('owner_id', user.id).maybeSingle();
  if (already) return NextResponse.json({ ok: true, documentId: payment.document_id });
  try {
    const verified = await verifyKkiapay(merchant, body.transactionId);
    if (verified.status !== 'SUCCESS' || verified.amount !== payment.amount || verified.partnerId !== payment.partner_id) return NextResponse.json({ error: 'Le prestataire n’a pas confirmé ce paiement pour ce document.' }, { status: 402 });
    const { data: saved, error } = await admin.from('document_payments').update({ status: 'success', provider_transaction_id: body.transactionId, method: verified.method, performed_at: verified.performedAt, receipt_number: `DF-${body.transactionId}` }).eq('id', payment.id).in('status', ['pending','success']).select('id').maybeSingle();
    if (error || !saved) return NextResponse.json({ error: 'Cette transaction a déjà été utilisée ou ne peut pas être attribuée.' }, { status: 409 });
    const { error: grantError } = await admin.from('document_entitlements').upsert({ document_id: payment.document_id, owner_id: user.id, payment_id: payment.id }, { onConflict: 'document_id' });
    if (grantError) return NextResponse.json({ error: 'Paiement confirmé, mais activation différée. Actualisez la page dans quelques secondes.' }, { status: 503 });
    const { data: document } = await admin.from('documents').select('payload').eq('id', payment.document_id).eq('owner_id', user.id).maybeSingle();
    if (document?.payload) {
      const payload = { ...(document.payload as Record<string, unknown>), isPublic: true, status: 'En attente', updatedAt: verified.performedAt };
      await admin.from('documents').update({ payload, status: 'En attente', is_public: true, updated_at: verified.performedAt }).eq('id', payment.document_id).eq('owner_id', user.id);
    }
    return NextResponse.json({ ok: true, documentId: payment.document_id, receiptNumber: `DF-${body.transactionId}` });
  } catch {
    return NextResponse.json({ error: 'Vérification impossible auprès de KKiaPay. Aucun accès n’a été débloqué.' }, { status: 502 });
  }
}
