import { describe, expect, it } from 'vitest';
import { authErrorMessage } from '@/lib/auth-error-message';

describe('authErrorMessage', () => {
  it('affiche un message distinct pour une indisponibilité 503', () => {
    expect(authErrorMessage({ status: 503, message: 'Internal server error' })).toContain('Service temporairement indisponible.');
    expect(authErrorMessage({ statusCode: 503 })).toContain('Service temporairement indisponible.');
  });

  it('reconnaît les erreurs imbriquées retournées par Better Auth', () => {
    expect(authErrorMessage({ status: 401, error: { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' } }))
      .toContain('Adresse e-mail ou mot de passe incorrect');
    expect(authErrorMessage({ status: 500, error: { message: 'Database unavailable' } }))
      .toContain('Service temporairement indisponible');
  });

  it('conserve les messages existants pour les autres erreurs', () => {
    expect(authErrorMessage({ status: 401, message: 'Invalid login credentials' })).toContain('Adresse e-mail ou mot de passe incorrect');
    expect(authErrorMessage(new Error('Le lien de réinitialisation est invalide.'))).toBe('Le lien de réinitialisation est invalide.');
  });
});
