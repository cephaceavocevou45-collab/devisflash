import 'server-only';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth';
import { isAdminEmail } from '@/lib/admin';

export { isAdminEmail };

export async function getAuthSession() {
  if (!process.env.DATABASE_URL) return null;
  if (process.env.NODE_ENV === 'production' && (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32)) return null;
  return auth.api.getSession({ headers: await headers() });
}
