import 'server-only';
import { createHmac } from 'node:crypto';
import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';

/** A database-backed fixed-window limiter that also works across server instances. */
export async function rateLimitResponse(
  request: Request,
  scope: string,
  maxRequests: number,
  windowSeconds = 60,
): Promise<NextResponse | null> {
  const hmacSecret = process.env.RATE_LIMIT_SECRET;
  if (!process.env.DATABASE_URL || !hmacSecret) {
    return NextResponse.json({ error: 'La protection anti-abus est momentanément indisponible.' }, { status: 503 });
  }

  // Use hosting-provided address headers and never persist the raw address.
  const forwarded = request.headers.get('x-vercel-forwarded-for')
    || request.headers.get('x-real-ip')
    || request.headers.get('x-forwarded-for');
  const address = forwarded?.split(',')[0]?.trim().slice(0, 100) || 'unknown';
  const keyHash = createHmac('sha256', hmacSecret).update(`${scope}:${address}`).digest('hex');
  let current;
  try {
    const result = await db.execute(sql`
      INSERT INTO api_rate_limits (key_hash, window_started_at, request_count)
      VALUES (${keyHash}, now(), 1)
      ON CONFLICT (key_hash) DO UPDATE SET
        window_started_at = CASE
          WHEN api_rate_limits.window_started_at <= now() - make_interval(secs => ${windowSeconds}) THEN now()
          ELSE api_rate_limits.window_started_at
        END,
        request_count = CASE
          WHEN api_rate_limits.window_started_at <= now() - make_interval(secs => ${windowSeconds}) THEN 1
          ELSE api_rate_limits.request_count + 1
        END
      RETURNING request_count, window_started_at
    `);
    current = result.rows[0] as { request_count: number; window_started_at: Date } | undefined;
  } catch {
    return NextResponse.json({ error: 'La protection anti-abus est momentanément indisponible.' }, { status: 503 });
  }
  if (!current) return NextResponse.json({ error: 'La protection anti-abus est momentanément indisponible.' }, { status: 503 });
  if (Number(current.request_count) > maxRequests) {
    const elapsed = Math.floor((Date.now() - new Date(current.window_started_at).getTime()) / 1000);
    const retryAfter = Math.max(1, windowSeconds - elapsed);
    return NextResponse.json(
      { error: 'Trop de requêtes. Réessayez dans quelques instants.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter), 'Cache-Control': 'no-store' } },
    );
  }
  return null;
}
