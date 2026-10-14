import 'server-only';
import { createHmac } from 'node:crypto';
import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';

type RateLimitFailure = 'secret_missing' | 'database_url_missing' | 'table_missing' | 'database_unreachable' | 'database_error';

function failureKind(error?: unknown): RateLimitFailure {
  if (!process.env.RATE_LIMIT_SECRET) return 'secret_missing';
  if (!process.env.DATABASE_URL) return 'database_url_missing';
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : '';
  if (code === '42P01') return 'table_missing';
  if (/^(08\w{3}|ECONNREFUSED|ECONNRESET|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|EPIPE)$/.test(code)) return 'database_unreachable';
  return 'database_error';
}

function logRateLimitFailure(kind: RateLimitFailure): void {
  const messages: Record<RateLimitFailure, string> = {
    secret_missing: 'Rate limiter unavailable: required secret is missing.',
    database_url_missing: 'Rate limiter unavailable: database configuration is missing.',
    table_missing: 'Rate limiter unavailable: database table api_rate_limits is missing.',
    database_unreachable: 'Rate limiter unavailable: database connection failed.',
    database_error: 'Rate limiter unavailable: database operation failed.',
  };
  console.error(messages[kind]);
  if (process.env.NODE_ENV !== 'development') return;
  const help: Partial<Record<RateLimitFailure, string>> = {
    secret_missing: 'RATE_LIMIT_SECRET manquant',
    database_url_missing: 'DATABASE_URL manquant',
    table_missing: 'Table api_rate_limits absente : exécute npm run db:migrate',
    database_unreachable: 'Base de données injoignable : vérifie DATABASE_URL et que PostgreSQL est accessible.',
    database_error: 'Erreur du limiteur de débit : vérifie la connexion à la base puis exécute npm run db:migrate si la table manque.',
  };
  console.info(`[DEV] ${help[kind]}`);
}

function unavailable(): NextResponse {
  return NextResponse.json({ error: 'La protection anti-abus est momentanément indisponible.' }, { status: 503 });
}

/** A database-backed fixed-window limiter that also works across server instances. */
export async function rateLimitResponse(
  request: Request,
  scope: string,
  maxRequests: number,
  windowSeconds = 60,
): Promise<NextResponse | null> {
  const hmacSecret = process.env.RATE_LIMIT_SECRET;
  if (!process.env.DATABASE_URL || !hmacSecret) {
    logRateLimitFailure(failureKind());
    return unavailable();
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
  } catch (error) {
    logRateLimitFailure(failureKind(error));
    return unavailable();
  }
  if (!current) {
    logRateLimitFailure(failureKind());
    return unavailable();
  }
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
