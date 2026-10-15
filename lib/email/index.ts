import 'server-only';
import { Resend } from 'resend';
import type { EmailProvider, TransactionalEmail } from './provider';

class ResendProvider implements EmailProvider {
  private readonly client: Resend;
  constructor(private readonly apiKey: string, private readonly from: string) {
    this.client = new Resend(apiKey);
  }
  async send(message: TransactionalEmail) {
    const { error } = await this.client.emails.send({ from: this.from, ...message });
    if (error) throw new Error('Le prestataire e-mail n’a pas pu envoyer le message.');
  }
}

export function getEmailProvider(): EmailProvider {
  const issue = emailConfigurationIssue();
  if (issue) throw new Error(issue);
  const key = process.env.RESEND_API_KEY!;
  const from = process.env.EMAIL_FROM!;
  return new ResendProvider(key, from);
}

/** Returns a safe diagnostic that names missing settings but never includes their values. */
export function emailConfigurationIssue(): string | null {
  const provider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (provider !== 'resend') return 'EMAIL_PROVIDER doit être configuré sur resend.';
  if (!process.env.RESEND_API_KEY) return 'RESEND_API_KEY est manquante.';
  if (!process.env.EMAIL_FROM) return 'EMAIL_FROM est manquante.';
  return null;
}

export async function sendTransactionalEmail(message: TransactionalEmail) {
  const issue = emailConfigurationIssue();
  if (issue && process.env.NODE_ENV === 'development') {
    const link = message.text?.match(/https?:\/\/[^\s<>"']+/i)?.[0]?.replace(/[),.;]+$/, '');
    if (!link) throw new Error('Le lien de sécurité ne peut pas être affiché en développement.');
    const kind = /réinitialiser|reset password/i.test(message.subject) ? 'Réinitialisation du mot de passe' : 'Vérification de l’adresse e-mail';
    console.info(`[DEV] ${kind} — e-mail non envoyé : ${link}`);
    return;
  }
  await getEmailProvider().send(message);
}
