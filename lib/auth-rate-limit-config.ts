/** Explicit auth throttles shared by every serverless instance through PostgreSQL. */
export const authRateLimitConfig = {
  enabled: true,
  storage: 'database' as const,
  modelName: 'rateLimit',
  window: 60,
  max: 60,
  customRules: {
    '/sign-in/email': { window: 60, max: 5 },
    '/sign-up/email': { window: 60 * 60, max: 5 },
    '/request-password-reset': { window: 60 * 60, max: 3 },
  },
};
