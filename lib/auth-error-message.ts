export function authErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const record = error as { status?: unknown; statusCode?: unknown; message?: unknown };
    const status = Number(record.status ?? record.statusCode);
    if (status === 503) return 'Service temporairement indisponible. Réessayez dans un instant.';
    const message = typeof record.message === 'string' ? record.message : '';
    const normalized = message.toLowerCase();
    if (normalized.includes('invalid login credentials') || normalized.includes('user not found') || normalized.includes('invalid credentials')) {
      return 'Adresse e-mail ou mot de passe incorrect. Si vous n’avez pas encore de compte, créez-en un.';
    }
    if (normalized.includes('user already registered')) return 'Cette adresse e-mail possède déjà un compte. Connectez-vous.';
    if (message) return message;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Une erreur est survenue. Réessayez dans un instant.';
}
