import 'server-only';
import { createHmac } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

/** A database-backed fixed-window limiter that also works across server instances. */
export async function rateLimitResponse(
  request: Request,
  scope: string,
  maxRequests: number,
  windowSeconds = 60,
): Promise<NextResponse | null> {
  const admin = getSupabaseAdmin();
  const hmacSecret = process.env.RATE_LIMIT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!admin || !hmacSecret) {
    return NextResponse.json({ error: 'La protection anti-abus est momentanément indisponible.' }, { status: 503 });
  }

  // Use hosting-provided address headers and never persist the raw address.
  const forwarded = request.headers.get('x-vercel-forwarded-for')
    || request.headers.get('x-real-ip')
    || request.headers.get('x-forwarded-for');
  const address = forwarded?.split(',')[0]?.trim().slice(0, 100) || 'unknown';
  const keyHash = createHmac('sha256', hmacSecret).update(`${scope}:${address}`).digest('hex');
  const { data, error } = await admin.rpc('consume_api_rate_limit', {
    p_key_hash: keyHash,
    p_max_requests: maxRequests,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    return NextResponse.json({ error: 'La protection anti-abus est momentanément indisponible.' }, { status: 503 });
  }

  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.allowed) {
    const retryAfter = Math.max(1, Number(result?.retry_after_seconds) || windowSeconds);
    return NextResponse.json(
      { error: 'Trop de requêtes. Réessayez dans quelques instants.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter), 'Cache-Control': 'no-store' } },
    );
  }
  return null;
}
