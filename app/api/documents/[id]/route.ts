import { NextResponse } from 'next/server';
import type { InvoiceDocument } from '@/lib/types';
import { getSupabaseServer } from '@/lib/supabase/server';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await getSupabaseServer();
  if (!supabase) return NextResponse.json({ error: 'Supabase non configuré.' }, { status: 503 });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
  const { data, error } = await supabase.from('documents').select('id,payload,status,is_public').eq('id', id).eq('owner_id', user.id).maybeSingle();
  if (error || !data) return NextResponse.json({ error: 'Document introuvable.' }, { status: 404 });
  if (data.is_public) return NextResponse.json({ error: 'Ce document est déjà publié. Dupliquez-le pour créer une nouvelle version.' }, { status: 409 });
  const { data: entitlement } = await supabase.from('document_entitlements').select('document_id').eq('document_id', id).eq('owner_id', user.id).maybeSingle();
  return NextResponse.json({ document: { ...(data.payload as InvoiceDocument), id: data.id, status: data.status, isPublic: false }, unlocked: Boolean(entitlement) });
}
