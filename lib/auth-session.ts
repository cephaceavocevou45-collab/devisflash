import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { auth, type AuthSession } from '@/lib/auth';
import { isAdminEmail } from '@/lib/admin';
import { db } from '@/lib/db';
import { user } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

export { isAdminEmail };

/** Fail-closed account gate shared by every authenticated server entry point. */
export async function requireActiveUser(userId: string): Promise<boolean> {
  if (!process.env.DATABASE_URL || !userId) return false;
  try {
    const [account] = await db.select({ suspendedAt: user.suspendedAt })
      .from(user).where(eq(user.id, userId)).limit(1);
    return Boolean(account && !account.suspendedAt);
  } catch {
    return false;
  }
}

export async function requireSession() {
  const e2eSession = await getE2ESession();
  if (e2eSession) return e2eSession;
  if (!process.env.DATABASE_URL) return null;
  if (process.env.NODE_ENV === 'production' && (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32)) return null;
  const current = await auth.api.getSession({ headers: await headers() });
  if (!current?.user || !(await requireActiveUser(current.user.id))) return null;
  return current;
}

/**
 * Supports authenticated browser tests only when the E2E server explicitly
 * enables the mode and provides a fresh random secret. Production deployments
 * do not set either variable; the HttpOnly test cookie is never a user session.
 */
async function getE2ESession(): Promise<AuthSession | null> {
  const secret = process.env.DEVISFLASH_E2E_SESSION_SECRET;
  if (process.env.DEVISFLASH_E2E_MODE !== '1' || !secret) return null;

  const supplied = (await cookies()).get('devisflash-e2e-session')?.value;
  if (!supplied) return null;
  const expectedBytes = Buffer.from(secret);
  const suppliedBytes = Buffer.from(supplied);
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) return null;

  const now = new Date();
  const userId = 'e2e-verified-user';
  return {
    session: {
      id: 'e2e-verified-session', userId, token: 'e2e-only', expiresAt: new Date(now.getTime() + 60 * 60_000),
      createdAt: now, updatedAt: now, ipAddress: null, userAgent: null,
    },
    user: {
      id: userId, name: 'Compte E2E vérifié', email: 'e2e@example.test', emailVerified: true,
      image: null, createdAt: now, updatedAt: now, role: 'user',
    },
  } as AuthSession;
}

// Compatibility export: existing routes remain protected while migrating to the explicit name.
export const getAuthSession = requireSession;
