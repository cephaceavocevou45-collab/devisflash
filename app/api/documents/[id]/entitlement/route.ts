import { NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase/server';
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await getSupabaseServer();
  if (!supabase) return NextResponse.json({ error: 'Service de compte non configuré.' }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const { data, error } = await supabase.from('document_entitlements').select('document_id,payment_id').eq('document_id', id).eq('owner_id', user.id).maybeSingle();
  if (error) return NextResponse.json({ error: 'Impossible de vérifier le paiement.' }, { status: 500 });
  if (!data) return NextResponse.json({ unlocked: false });
  const { data: document } = await supabase.from('documents').select('status').eq('id', id).eq('owner_id', user.id).maybeSingle();
  const { data: payment } = await supabase.from('document_payments').select('receipt_number').eq('id', data.payment_id).eq('owner_id', user.id).maybeSingle();
  return NextResponse.json({ unlocked: true, status: document?.status ?? 'En attente', receiptNumber: payment?.receipt_number ?? null });
}
