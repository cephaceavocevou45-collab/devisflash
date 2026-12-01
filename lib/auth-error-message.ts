export function authErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const record = error as {
      status?: unknown;
      statusCode?: unknown;
      message?: unknown;
      code?: unknown;
      error?: unknown;
    };
    const nested = typeof record.error === 'object' && record.error !== null
      ? record.error as { message?: unknown; code?: unknown }
      : undefined;
    const status = Number(record.status ?? record.statusCode);
    const message = typeof nested?.message === 'string'
      ? nested.message
      : typeof record.message === 'string' ? record.message : '';
    const code = `${nested?.code ?? record.code ?? ''} ${message}`.toLowerCase();
    if (status === 503 || status >= 500 || code.includes('econnrefused') || code.includes('database') || code.includes('internal_server_error')) {
      return 'Service temporairement indisponible. La base de données ou le serveur d’authentification ne répond pas. Réessayez plus tard.';
    }
    if (code.includes('invalid login credentials') || code.includes('user not found') || code.includes('invalid credentials') || code.includes('invalid_email_or_password')) {
      return 'Adresse e-mail ou mot de passe incorrect. Si vous n’avez pas encore de compte, créez-en un.';
    }
    if (code.includes('user already registered') || code.includes('email_already_exists')) return 'Cette adresse e-mail possède déjà un compte. Connectez-vous.';
    if (code.includes('email not verified') || code.includes('email_not_verified')) return 'Confirmez votre adresse e-mail avant de vous connecter.';
    if (message && (!Number.isFinite(status) || status < 500)) return message;
  }
  if (error instanceof Error && error.message && !/fetch failed|network error|internal server error/i.test(error.message)) return error.message;
  if (error instanceof Error && /fetch failed|network error|internal server error/i.test(error.message)) {
    return 'Service temporairement indisponible. Le serveur d’authentification ne répond pas. Réessayez plus tard.';
  }
  return 'Une erreur est survenue. Réessayez dans un instant.';
}
