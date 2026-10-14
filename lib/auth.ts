import 'server-only';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { sql } from 'drizzle-orm';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from '@/lib/db';
import { account, rateLimit, session, user, verification } from '@/lib/db/schema';
import { sendTransactionalEmail } from '@/lib/email';
import { authRateLimitConfig } from '@/lib/auth-rate-limit-config';

const secret = process.env.BETTER_AUTH_SECRET;

export const auth = betterAuth({
  appName: 'DEVISFLASH',
  baseURL: process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
  // The API handler refuses requests without production secrets; this build-safe fallback
  // is used only while Next.js imports route modules during static analysis.
  secret: secret || 'build-only-secret-not-valid-for-running-auth-00000000000000000000',
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: { user, session, account, verification, rateLimit },
  }),
  rateLimit: authRateLimitConfig,
  hooks: {
    before: createAuthMiddleware(async (context) => {
      if (context.path !== '/sign-in/email') return;
      const candidate = context.body?.email;
      if (typeof candidate !== 'string') return;
      const normalizedEmail = candidate.trim().toLowerCase();
      const [account] = await db.select({ suspendedAt: user.suspendedAt }).from(user)
        .where(sql`lower(trim(${user.email})) = ${normalizedEmail}`).limit(1);
      if (account?.suspendedAt) {
        throw new APIError('FORBIDDEN', { message: 'Votre compte DEVISFLASH est suspendu. Contactez l’administration pour obtenir de l’aide.' });
      }
    }),
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user: accountUser, url }) => {
      await sendTransactionalEmail({
        to: accountUser.email,
        subject: 'Réinitialiser votre mot de passe DEVISFLASH',
        text: `Pour choisir un nouveau mot de passe, ouvrez ce lien : ${url}`,
        html: `<p>Pour choisir un nouveau mot de passe, <a href="${url}">ouvrez ce lien sécurisé</a>.</p><p>Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.</p>`,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user: accountUser, url }) => {
      await sendTransactionalEmail({
        to: accountUser.email,
        subject: 'Confirmez votre adresse e-mail — DEVISFLASH',
        text: `Confirmez votre adresse e-mail : ${url}`,
        html: `<p>Confirmez votre adresse pour activer votre espace DEVISFLASH : <a href="${url}">confirmer mon adresse</a>.</p>`,
      });
    },
  },
  user: {
    additionalFields: {
      role: { type: 'string', required: false, defaultValue: 'user', input: false },
    },
  },
  advanced: {
    useSecureCookies: process.env.NODE_ENV === 'production',
  },
});

export type AuthSession = typeof auth.$Infer.Session;
