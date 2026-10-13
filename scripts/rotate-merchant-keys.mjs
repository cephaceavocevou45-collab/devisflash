import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { config } from 'dotenv';
import pg from 'pg';

config({ path: ['.env.local', '.env'] });
const { Pool } = pg;
const oldKeyHex = process.env.MERCHANT_KEYS_ENCRYPTION_KEY_OLD;
const newKeyHex = process.env.MERCHANT_KEYS_ENCRYPTION_KEY_NEW;

function decodeKey(value) {
  if (!value || !/^[a-f0-9]{64}$/i.test(value)) throw new Error('Rotation keys must each contain exactly 64 hexadecimal characters.');
  return Buffer.from(value, 'hex');
}

function decrypt(value, key) {
  const [iv, tag, ciphertext] = value.split('.');
  if (!iv || !tag || !ciphertext) throw new Error('Stored merchant ciphertext is malformed.');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8'));
}

function encrypt(value, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')).join('.');
}

async function main() {
  const connectionString = process.env.DATABASE_URL_MIGRATIONS || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL_MIGRATIONS or DATABASE_URL is required.');
  const oldKey = decodeKey(oldKeyHex);
  const newKey = decodeKey(newKeyHex);
  if (oldKey.equals(newKey)) throw new Error('The new encryption key must differ from the current key.');
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  let count = 0;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT owner_id, encrypted_keys FROM merchant_payment_accounts FOR UPDATE');
    for (const row of rows) {
      const plaintext = decrypt(row.encrypted_keys, oldKey);
      const rotated = encrypt(plaintext, newKey);
      await client.query('UPDATE merchant_payment_accounts SET encrypted_keys = $1, updated_at = now() WHERE owner_id = $2', [rotated, row.owner_id]);
      count += 1;
    }
    await client.query('COMMIT');
    process.stdout.write(`Rotation complete. ${count} merchant record(s) re-encrypted.\n`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    const message = error instanceof Error ? error.message : 'unknown error';
    process.stderr.write(`Rotation aborted and rolled back: ${message}\n`);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Rotation failed.'}\n`);
  process.exitCode = 1;
});
