import { NextResponse } from 'next/server';
import { adminApiErrorResponse, requireAdmin } from '@/lib/admin-access';
import { setAdminUserSuspension } from '@/lib/data/admin';
import { sameOriginError } from '@/lib/security/origin';

export const runtime = 'nodejs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const originError = sameOriginError(request);
  if (originError) return originError;
  try {
    await requireAdmin(request);
    const { id } = await params;
    if (id.length > 128) return NextResponse.json({ error: 'Utilisateur invalide.' }, { status: 400 });
    const body = await request.json().catch(() => null) as { suspended?: unknown; reason?: unknown } | null;
    if (!body || typeof body.suspended !== 'boolean' || typeof body.reason !== 'string') return NextResponse.json({ error: 'Action et motif obligatoires.' }, { status: 400 });
    const result = await setAdminUserSuspension({
      targetUserId: id,
      suspended: body.suspended,
      reason: body.reason,
      ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
      userAgent: request.headers.get('user-agent'),
    });
    if (result.kind === 'suspended' || result.kind === 'reactivated') return NextResponse.json({ ok: true, status: result.kind });
    if (result.kind === 'self') return NextResponse.json({ error: 'Vous ne pouvez pas modifier votre propre compte.' }, { status: 409 });
    if (result.kind === 'admin') return NextResponse.json({ error: 'Un compte administrateur de la liste autorisée ne peut pas être suspendu.' }, { status: 403 });
    if (result.kind === 'unchanged') return NextResponse.json({ error: 'Le compte est déjà dans cet état.' }, { status: 409 });
    if (result.kind === 'missing') return NextResponse.json({ error: 'Utilisateur introuvable.' }, { status: 404 });
    return NextResponse.json({ error: 'Le motif doit contenir entre 5 et 1 000 caractères.' }, { status: 400 });
  } catch (error) {
    const authResponse = adminApiErrorResponse(error);
    if (authResponse) return authResponse;
    return NextResponse.json({ error: 'Impossible de modifier l’état du compte.' }, { status: 500 });
  }
}
