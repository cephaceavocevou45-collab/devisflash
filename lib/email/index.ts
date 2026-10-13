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
  const provider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (provider !== 'resend') throw new Error('EMAIL_PROVIDER doit être configuré sur resend.');
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) throw new Error('RESEND_API_KEY et EMAIL_FROM sont requis pour l’envoi des e-mails.');
  return new ResendProvider(key, from);
}

export async function sendTransactionalEmail(message: TransactionalEmail) {
  await getEmailProvider().send(message);
}
