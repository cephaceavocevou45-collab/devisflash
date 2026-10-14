import { describe, expect, it } from 'vitest';
import { authErrorMessage } from '@/lib/auth-error-message';

describe('authErrorMessage', () => {
  it('affiche un message distinct pour une indisponibilité 503', () => {
    expect(authErrorMessage({ status: 503, message: 'Internal server error' })).toBe('Service temporairement indisponible. Réessayez dans un instant.');
    expect(authErrorMessage({ statusCode: 503 })).toBe('Service temporairement indisponible. Réessayez dans un instant.');
  });

  it('conserve les messages existants pour les autres erreurs', () => {
    expect(authErrorMessage({ status: 401, message: 'Invalid login credentials' })).toContain('Adresse e-mail ou mot de passe incorrect');
    expect(authErrorMessage(new Error('Le lien de réinitialisation est invalide.'))).toBe('Le lien de réinitialisation est invalide.');
  });
});
