import 'server-only';

/** Administrator membership comes only from a server environment allowlist. */
const ADMIN_EMAILS = new Set((process.env.ADMIN_EMAILS || '')
  .split(',').map((email) => email.trim().toLowerCase()).filter(Boolean));

export function isAdminEmail(email: string | null | undefined) {
  return Boolean(email && ADMIN_EMAILS.has(email.trim().toLowerCase()));
}

export function isVerifiedAdmin(user: { email?: string | null; emailVerified?: boolean; email_confirmed_at?: string | null } | null | undefined) {
  const verified = Boolean(user?.emailVerified || user?.email_confirmed_at);
  return verified && isAdminEmail(user?.email);
}
