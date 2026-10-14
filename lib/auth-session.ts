import 'server-only';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth';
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
  if (!process.env.DATABASE_URL) return null;
  if (process.env.NODE_ENV === 'production' && (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32)) return null;
  const current = await auth.api.getSession({ headers: await headers() });
  if (!current?.user || !(await requireActiveUser(current.user.id))) return null;
  return current;
}

// Compatibility export: existing routes remain protected while migrating to the explicit name.
export const getAuthSession = requireSession;
