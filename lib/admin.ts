import 'server-only';

/** Administrator membership comes only from a server environment allowlist. */
const ADMIN_EMAILS = new Set((process.env.ADMIN_EMAILS || '')
  .split(',').map((email) => email.trim().toLowerCase()).filter(Boolean));

export function isVerifiedAdmin(user: { email?: string | null; emailVerified?: boolean; email_confirmed_at?: string | null } | null | undefined) {
  const verified = Boolean(user?.emailVerified || user?.email_confirmed_at);
  return verified && Boolean(user?.email && ADMIN_EMAILS.has(user.email.trim().toLowerCase()));
}
