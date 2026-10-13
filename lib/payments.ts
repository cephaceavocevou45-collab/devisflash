import 'server-only';
import { createDecipheriv, createCipheriv, randomBytes } from 'node:crypto';

export type MerchantKeys = { publicKey: string; privateKey: string; secretKey: string; webhookSecret?: string; sandbox: boolean };

function encryptionKey(raw: string | undefined = process.env.MERCHANT_KEYS_ENCRYPTION_KEY) {
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw)) throw new Error('MERCHANT_KEYS_ENCRYPTION_KEY doit contenir 64 caractères hexadécimaux.');
  return Buffer.from(raw, 'hex');
}

export function encryptMerchantKeysWithKey(keys: MerchantKeys, rawKey: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(rawKey), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(keys), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

export function encryptMerchantKeys(keys: MerchantKeys) {
  return encryptMerchantKeysWithKey(keys, process.env.MERCHANT_KEYS_ENCRYPTION_KEY || '');
}

export function decryptMerchantKeysWithKey(value: string, rawKey: string): MerchantKeys {
  const [ivText, tagText, encryptedText] = value.split('.');
  if (!ivText || !tagText || !encryptedText) throw new Error('Clés marchand illisibles.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(rawKey), Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64url')), decipher.final()]).toString('utf8')) as MerchantKeys;
}

export function decryptMerchantKeys(value: string): MerchantKeys {
  return decryptMerchantKeysWithKey(value, process.env.MERCHANT_KEYS_ENCRYPTION_KEY || '');
}

export function getPlatformMerchant(): MerchantKeys | null {
  const { KKIAPAY_PUBLIC_KEY, KKIAPAY_PRIVATE_KEY, KKIAPAY_SECRET_KEY } = process.env;
  if (!KKIAPAY_PUBLIC_KEY || !KKIAPAY_PRIVATE_KEY || !KKIAPAY_SECRET_KEY) return null;
  return { publicKey: KKIAPAY_PUBLIC_KEY, privateKey: KKIAPAY_PRIVATE_KEY, secretKey: KKIAPAY_SECRET_KEY, webhookSecret: process.env.KKIAPAY_WEBHOOK_SECRET, sandbox: process.env.KKIAPAY_SANDBOX === 'true' };
}

export async function verifyKkiapay(keys: MerchantKeys, transactionId: string) {
  const baseUrl = keys.sandbox ? 'https://api-sandbox.kkiapay.me' : 'https://api.kkiapay.me';
  const response = await fetch(`${baseUrl}/api/v1/transactions/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': keys.publicKey, 'x-secret-key': keys.secretKey, 'x-private-key': keys.privateKey },
    body: JSON.stringify({ transactionId }), cache: 'no-store', signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`KKiaPay verification failed (${response.status}).`);
  const result = await response.json();
  const payment = result?.transaction ?? result?.data ?? result;
  const parsedDate = new Date(payment?.performedAt ?? payment?.performed_at ?? Date.now());
  return {
    status: String(payment?.status ?? payment?.state ?? (payment?.isPaymentSucces === true ? 'SUCCESS' : payment?.isPaymentSucces === false ? 'FAILED' : '')).toUpperCase(),
    transactionId: String(payment?.transactionId ?? payment?.transaction_id ?? transactionId),
    amount: Number(payment?.amount),
    partnerId: String(payment?.partnerId ?? payment?.partner_id ?? ''),
    method: String(payment?.source ?? payment?.method ?? 'Mobile Money'),
    performedAt: Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString(),
  };
}

export function configuredDocumentPrice() {
  const value = Number(process.env.DEVISFLASH_DOCUMENT_PRICE_XOF);
  return Number.isInteger(value) && value > 0 ? value : null;
}
