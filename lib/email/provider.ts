export type TransactionalEmail = {
  to: string;
  subject: string;
  html: string;
  text?: string;
};

export interface EmailProvider {
  send(message: TransactionalEmail): Promise<void>;
}
