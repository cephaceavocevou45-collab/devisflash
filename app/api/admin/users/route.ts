import { NextResponse } from 'next/server';
import { adminApiErrorResponse, requireAdmin } from '@/lib/admin-access';
import { getAdminUsers } from '@/lib/data/admin';

export const runtime = 'nodejs';

type PostgresFailure = { code: string | null; missingObject: { kind: 'column' | 'relation'; name: string } | null };

function postgresFailure(error: unknown): PostgresFailure {
  const connectionErrorCodes = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EHOSTUNREACH', 'ETIMEDOUT', 'EPIPE']);
  const seen = new Set<object>();
  const pending: unknown[] = [error];
  const failures: object[] = [];
  let code: string | null = null;
  while (pending.length) {
    const current = pending.shift();
    if (!current || typeof current !== 'object' || seen.has(current)) continue;
    seen.add(current);
    failures.push(current);
    const value = current as Record<string, unknown>;
    if (!code && typeof value.code === 'string' && (/^[A-Z0-9]{5}$/.test(value.code) || connectionErrorCodes.has(value.code))) code = value.code;
    for (const key of ['cause', 'originalError', 'driverError', 'parent']) {
      if (value[key] && value[key] !== current) pending.push(value[key]);
    }
  }

  const safeIdentifier = (value: unknown) => typeof value === 'string' && /^[a-zA-Z_][a-zA-Z0-9_$]*(?:\.[a-zA-Z_][a-zA-Z0-9_$]*)?$/.test(value) ? value : null;
  for (const failure of failures) {
    const value = failure as Record<string, unknown>;
    const message = typeof value.message === 'string' ? value.message : '';
    if (code === '42703') {
      const name = safeIdentifier(value.column) ?? message.match(/column\s+["']?((?:[a-zA-Z_][\w$]*\.)?[a-zA-Z_][\w$]*)["']?\s+does not exist/i)?.[1];
      if (name && safeIdentifier(name)) return { code, missingObject: { kind: 'column', name } };
    }
    if (code === '42P01') {
      const name = safeIdentifier(value.table) ?? message.match(/relation\s+["']?((?:[a-zA-Z_][\w$]*\.)?[a-zA-Z_][\w$]*)["']?\s+does not exist/i)?.[1];
      if (name && safeIdentifier(name)) return { code, missingObject: { kind: 'relation', name } };
    }
  }
  return { code, missingObject: null };
}

function isDatabaseUnavailable(code: string | null) {
  return Boolean(code && (/^(08\w{3}|ECONNREFUSED|ECONNRESET|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|EPIPE)$/.test(code)));
}

function positiveInteger(value: string | null, fallback: number, max: number) {
  if (!value) return fallback;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : null;
}

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const page = positiveInteger(params.get('page'), 1, 1_000_000);
    const pageSize = positiveInteger(params.get('pageSize'), 20, 50);
    const query = params.get('q')?.trim() || undefined;
    if (page === null || pageSize === null) return NextResponse.json({ error: 'Pagination invalide.' }, { status: 400 });
    if (query && (query.length > 100 || /[\u0000-\u001f]/.test(query))) return NextResponse.json({ error: 'Recherche invalide.' }, { status: 400 });
    const result = await getAdminUsers({ page, pageSize, query });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const authResponse = adminApiErrorResponse(error);
    if (authResponse) return authResponse;
    const failure = postgresFailure(error);
    if (failure.code === '42703' || failure.code === '42P01') {
      const detail = failure.missingObject ? `missing ${failure.missingObject.kind} ${failure.missingObject.name}` : 'missing database schema object';
      console.error(`Admin users endpoint: ${detail} (PostgreSQL ${failure.code}).`);
      return NextResponse.json({ kind: 'migration_missing', error: 'Le schéma de la base doit être mis à jour. L’administrateur doit appliquer les migrations avec npm run db:migrate.' }, { status: 503 });
    }
    if (isDatabaseUnavailable(failure.code)) {
      console.error(`Admin users endpoint: database connection unavailable (PostgreSQL ${failure.code}).`);
      return NextResponse.json({ kind: 'database_unavailable', error: 'La base de données est temporairement inaccessible. Vérifiez la connexion puis réessayez.' }, { status: 503 });
    }
    console.error(`Admin users endpoint: unexpected failure${failure.code ? ` (PostgreSQL ${failure.code})` : ` (${error instanceof Error ? error.name : 'unknown error'})`}.`);
    return NextResponse.json({ kind: 'internal_error', error: 'Une erreur interne empêche le chargement. Réessayez ; si le problème persiste, consultez les journaux serveur.' }, { status: 500 });
  }
}
