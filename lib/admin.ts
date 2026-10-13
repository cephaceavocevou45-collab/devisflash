import 'server-only';

/** The administrator's address is checked only on the server. It is not a client role claim. */
export const ADMIN_EMAIL=(process.env.ADMIN_EMAIL||'cephacemacevo@gmail.com').trim().toLowerCase();

export function isVerifiedAdmin(user: { email?: string; email_confirmed_at?: string | null } | null | undefined) {
  return Boolean(user?.email_confirmed_at)
    && user?.email?.trim().toLowerCase() === ADMIN_EMAIL;
}
