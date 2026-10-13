import { NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { TERMS_VERSION } from '@/lib/legal';

export const runtime = 'nodejs';
async function currentUser() {
  const supabase = await getSupabaseServer();
  if (!supabase) return { error: NextResponse.json({ error: 'Service indisponible.' }, { status: 503 }) };
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: 'Connexion requise.' }, { status: 401 }) };
  const admin = getSupabaseAdmin();
  if (!admin) return { error: NextResponse.json({ error: 'Service indisponible.' }, { status: 503 }) };
  return { user, admin };
}

export async function GET() {
  const context = await currentUser();
  if ('error' in context) return context.error;
  const { data, error } = await context.admin.from('legal_acceptances').select('terms_version').eq('user_id', context.user.id).eq('terms_version', TERMS_VERSION).maybeSingle();
  if (error) return NextResponse.json({ error: 'Impossible de vérifier votre acceptation.' }, { status: 503 });
  return NextResponse.json({ accepted: Boolean(data), version: TERMS_VERSION });
}

export async function POST(request: Request) {
  const context = await currentUser();
  if ('error' in context) return context.error;
  const body = await request.json().catch(() => ({}));
  if (body.accept !== true || body.version !== TERMS_VERSION) return NextResponse.json({ error: 'Acceptation des CGU invalide.' }, { status: 400 });
  const { error } = await context.admin.from('legal_acceptances').upsert({ user_id: context.user.id, terms_version: TERMS_VERSION }, { onConflict: 'user_id,terms_version', ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: 'Impossible d’enregistrer votre acceptation.' }, { status: 503 });
  return NextResponse.json({ accepted: true, version: TERMS_VERSION });
}
