import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { sendTransactionalEmail } from '@/lib/email';

describe('transactional email development fallback', () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});

  beforeEach(() => {
    vi.stubEnv('EMAIL_PROVIDER', '');
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('EMAIL_FROM', '');
    info.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['verification', 'Confirmez votre adresse e-mail — DEVISFLASH', 'https://devisflash.test/verify?token=verify-token', 'Vérification de l’adresse e-mail'],
    ['password reset', 'Réinitialiser votre mot de passe DEVISFLASH', 'https://devisflash.test/reset?token=reset-token', 'Réinitialisation du mot de passe'],
  ])('logs a %s link in development without sending mail', async (_case, subject, link, label) => {
    vi.stubEnv('NODE_ENV', 'development');
    await sendTransactionalEmail({ to: 'person@example.test', subject, html: `<a href="${link}">Ouvrir</a>`, text: `Ouvrez : ${link}` });
    expect(info).toHaveBeenCalledOnce();
    expect(info.mock.calls[0][0]).toContain(label);
    expect(info.mock.calls[0][0]).toContain(link);
    expect(info.mock.calls[0][0]).not.toContain('person@example.test');
  });

  it('fails in production without logging a link or secret', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('RESEND_API_KEY', 'never-log-this-secret');
    const link = 'https://devisflash.test/verify?token=private-token';
    await expect(sendTransactionalEmail({ to: 'person@example.test', subject: 'Confirmez votre adresse', html: '', text: link }))
      .rejects.toThrow('EMAIL_PROVIDER doit être configuré sur resend.');
    expect(info).not.toHaveBeenCalled();
    expect(JSON.stringify(info.mock.calls)).not.toContain(link);
    expect(JSON.stringify(info.mock.calls)).not.toContain('never-log-this-secret');
  });
});
