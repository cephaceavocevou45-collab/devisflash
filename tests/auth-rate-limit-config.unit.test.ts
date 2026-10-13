import { describe, expect, it } from 'vitest';
import { authRateLimitConfig } from '@/lib/auth-rate-limit-config';

describe('Better Auth rate limiting', () => {
  it('uses persistent database storage for serverless consistency', () => {
    expect(authRateLimitConfig).toMatchObject({ enabled: true, storage: 'database', modelName: 'rateLimit', window: 60, max: 60 });
  });

  it('sets explicit limits for email sign-in, sign-up and password reset', () => {
    expect(authRateLimitConfig.customRules).toEqual({
      '/sign-in/email': { window: 60, max: 5 },
      '/sign-up/email': { window: 3600, max: 5 },
      '/request-password-reset': { window: 3600, max: 3 },
    });
  });
});
