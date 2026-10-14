import 'server-only';
import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth-session';
import { isAdminEmail } from '@/lib/admin';
import { rateLimitResponse } from '@/lib/rate-limit';

export class AdminAccessError extends Error {
  constructor(readonly authenticated: boolean) {
    super('Admin access denied');
    this.name = 'AdminAccessError';
  }
}

export class AdminRateLimitError extends Error {
  constructor(readonly response: NextResponse) {
    super('Admin rate limit exceeded');
    this.name = 'AdminRateLimitError';
  }
}

/** Central admin gate. Passing a request also enforces the shared database-backed API limit. */
export async function requireAdmin(request?: Request) {
  if (request) {
    const limited = await rateLimitResponse(request, 'admin-api', 60, 60);
    if (limited) throw new AdminRateLimitError(limited);
  }

  const current = await getAuthSession();
  const user = current?.user;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new AdminAccessError(Boolean(user));
  }
  return user;
}

/** API callers deliberately receive the same response for missing sessions and non-admins. */
export function adminApiErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof AdminRateLimitError) return error.response;
  if (error instanceof AdminAccessError) {
    return NextResponse.json({ error: 'Accès réservé à l’administration.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  return null;
}
