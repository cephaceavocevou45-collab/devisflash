import 'server-only';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth';

export async function getAuthSession() {
  if (!process.env.DATABASE_URL) return null;
  return auth.api.getSession({ headers: await headers() });
}

const adminEmails = new Set(
  (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);

export function isAdminEmail(email: string | null | undefined) {
  return Boolean(email && adminEmails.has(email.trim().toLowerCase()));
}
