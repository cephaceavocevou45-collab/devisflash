import { withSentryConfig } from '@sentry/nextjs/config';
/** @type {import('next').NextConfig} */
const sentryOrigin = (() => {
  try { return process.env.SENTRY_DSN ? new URL(process.env.SENTRY_DSN).origin : ''; }
  catch { return ''; }
})();
const r2Origin = process.env.R2_ACCOUNT_ID && /^[a-z0-9]+$/i.test(process.env.R2_ACCOUNT_ID)
  ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
  : 'https://*.r2.cloudflarestorage.com';
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https://*.kkiapay.me",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"} https://cdn.kkiapay.me https://*.kkiapay.me`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${r2Origin} https://*.r2.dev`,
  "font-src 'self' data:",
  `connect-src 'self' https://*.kkiapay.me https://api.kkiapay.me https://api-sandbox.kkiapay.me${sentryOrigin ? ` ${sentryOrigin}` : ''}`,
  "frame-src 'self' https://*.kkiapay.me",
  "worker-src 'self' blob:",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://*.kkiapay.me")' },
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }] : []),
];

const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['127.0.0.1'],
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};
export default withSentryConfig(nextConfig, {
  silent: true,
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  telemetry: false,
});
