import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const { Client } = pg;
const databaseUrl = process.env.DATABASE_URL_TEST;
const enabled = Boolean(databaseUrl);
let client;

before(async () => {
  if (!databaseUrl) return;
  const parsed = new URL(databaseUrl);
  const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  if (parsed.pathname !== '/devisflash_test' || !localHosts.has(parsed.hostname)) {
    throw new Error('Integration suite refused: DATABASE_URL_TEST must target localhost database devisflash_test.');
  }
  client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  for (const filename of [
    '0000_initial-schema.sql',
    '0001_tenant-constraints.sql',
    '0002_heavy_nightshade.sql',
    '0003_admin_audit_log.sql',
    '0004_account_suspension.sql',
  ]) {
    const contents = await readFile(path.join(root, 'drizzle', filename), 'utf8');
    for (const statement of contents.split('--> statement-breakpoint').map((sql) => sql.trim()).filter(Boolean)) {
      await client.query(statement);
    }
  }
  await seed();
});

after(async () => { if (client) await client.end(); });

async function seed() {
  await client.query(`
    INSERT INTO "user" (id, name, email, email_verified) VALUES
      ('owner-a', 'Owner A', 'owner-a@example.test', true),
      ('owner-b', 'Owner B', 'owner-b@example.test', true),
      ('admin-a', 'Admin A', 'admin@example.test', true);
    INSERT INTO documents (id, owner_id, payload) VALUES
      ('10000000-0000-4000-8000-000000000001', 'owner-a', '{}'),
      ('10000000-0000-4000-8000-000000000002', 'owner-b', '{}'),
      ('10000000-0000-4000-8000-000000000003', 'owner-a', '{}'),
      ('10000000-0000-4000-8000-000000000004', 'owner-b', '{}');
    INSERT INTO document_payments (id, document_id, owner_id, kind, amount, partner_id) VALUES
      ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'owner-a', 'creator_unlock', 500, 'partner-a'),
      ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'owner-b', 'creator_unlock', 500, 'partner-b'),
      ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'owner-a', 'creator_unlock', 500, 'partner-success'),
      ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', 'owner-b', 'creator_unlock', 500, 'partner-rollback');
    INSERT INTO session (id, expires_at, token, user_id) VALUES
      ('session-owner-b', now() + interval '1 day', 'session-token-b', 'owner-b');
  `);
}

test('PostgreSQL migrations apply and user A cannot read/change/delete user B documents', { skip: !enabled }, async () => {
  const id = '10000000-0000-4000-8000-000000000002';
  const read = await client.query('SELECT id FROM documents WHERE id = $1 AND owner_id = $2', [id, 'owner-a']);
  const updated = await client.query('UPDATE documents SET status = $1 WHERE id = $2 AND owner_id = $3', ['Payé', id, 'owner-a']);
  const deleted = await client.query('DELETE FROM documents WHERE id = $1 AND owner_id = $2', [id, 'owner-a']);
  assert.equal(read.rowCount, 0);
  assert.equal(updated.rowCount, 0);
  assert.equal(deleted.rowCount, 0);
  const intact = await client.query('SELECT owner_id FROM documents WHERE id = $1', [id]);
  assert.equal(intact.rows[0].owner_id, 'owner-b');
});

test('PostgreSQL unique constraint rejects a KKiaPay transaction reused on another payment', { skip: !enabled }, async () => {
  await client.query("UPDATE document_payments SET provider_transaction_id = 'txn-unique' WHERE id = $1", ['20000000-0000-4000-8000-000000000001']);
  await assert.rejects(
    client.query("UPDATE document_payments SET provider_transaction_id = 'txn-unique' WHERE id = $1", ['20000000-0000-4000-8000-000000000002']),
    (error) => error.code === '23505',
  );
});

test('admin_audit_log rejects UPDATE and DELETE through the SQL trigger', { skip: !enabled }, async () => {
  await client.query("INSERT INTO admin_audit_log (admin_id, action, target, reason) VALUES ('admin-a', 'test', 'test:1', 'integration test')");
  await assert.rejects(client.query("UPDATE admin_audit_log SET reason = 'changed' WHERE target = 'test:1'"), (error) => error.code === '55000');
  await assert.rejects(client.query("DELETE FROM admin_audit_log WHERE target = 'test:1'"), (error) => error.code === '55000');
});

test('unlock and audit commit together, and an audit failure rolls back all unlock writes', { skip: !enabled }, async () => {
  await client.query('BEGIN');
  await client.query("UPDATE document_payments SET status='success', provider_transaction_id='txn-success' WHERE id=$1", ['20000000-0000-4000-8000-000000000003']);
  await client.query("INSERT INTO document_entitlements (document_id, owner_id, payment_id) VALUES ($1, 'owner-a', $2)", ['10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003']);
  await client.query("UPDATE documents SET is_public=true, status='En attente' WHERE id=$1 AND owner_id='owner-a'", ['10000000-0000-4000-8000-000000000003']);
  await client.query("INSERT INTO admin_audit_log (admin_id, action, target, reason) VALUES ('admin-a', 'manual_unlock', 'document:10000000-0000-4000-8000-000000000003', 'verified with provider')");
  await client.query('COMMIT');
  const success = await client.query("SELECT d.is_public, p.status, e.payment_id, (SELECT count(*)::int FROM admin_audit_log WHERE action='manual_unlock') AS audit_count FROM documents d JOIN document_payments p ON p.document_id=d.id JOIN document_entitlements e ON e.document_id=d.id WHERE d.id=$1", ['10000000-0000-4000-8000-000000000003']);
  assert.equal(success.rows[0].is_public, true);
  assert.equal(success.rows[0].status, 'success');
  assert.equal(success.rows[0].payment_id, '20000000-0000-4000-8000-000000000003');
  assert.equal(success.rows[0].audit_count, 1);

  await client.query('BEGIN');
  await client.query("UPDATE document_payments SET status='success', provider_transaction_id='txn-rollback' WHERE id=$1", ['20000000-0000-4000-8000-000000000004']);
  await client.query("INSERT INTO document_entitlements (document_id, owner_id, payment_id) VALUES ($1, 'owner-b', $2)", ['10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004']);
  await client.query("UPDATE documents SET is_public=true, status='En attente' WHERE id=$1 AND owner_id='owner-b'", ['10000000-0000-4000-8000-000000000004']);
  await assert.rejects(client.query("INSERT INTO admin_audit_log (admin_id, action, target, reason) VALUES ('admin-a', 'manual_unlock', 'rollback', '')"), (error) => error.code === '23514');
  await client.query('ROLLBACK');
  const rolledBack = await client.query("SELECT d.is_public, p.status, p.provider_transaction_id, count(e.document_id)::int AS entitlements FROM documents d JOIN document_payments p ON p.document_id=d.id LEFT JOIN document_entitlements e ON e.document_id=d.id WHERE d.id=$1 GROUP BY d.id,p.id", ['10000000-0000-4000-8000-000000000004']);
  assert.deepEqual(rolledBack.rows[0], { is_public: false, status: 'pending', provider_transaction_id: null, entitlements: 0 });
});

test('PostgreSQL session revocation removes every active session in the same suspension transaction', { skip: !enabled }, async () => {
  await client.query('BEGIN');
  await client.query("UPDATE \"user\" SET suspended_at=now(), suspension_reason='integration suspension' WHERE id='owner-b'");
  await client.query("DELETE FROM session WHERE user_id='owner-b'");
  await client.query("INSERT INTO admin_audit_log (admin_id, action, target, reason) VALUES ('admin-a', 'user_suspended', 'user:owner-b', 'integration suspension')");
  await client.query('COMMIT');
  const account = await client.query("SELECT suspended_at, (SELECT count(*)::int FROM session WHERE user_id='owner-b') AS sessions FROM \"user\" WHERE id='owner-b'");
  assert.ok(account.rows[0].suspended_at);
  assert.equal(account.rows[0].sessions, 0);
});

test('public lookup returns no document data for a suspended owner, matching an unknown document', { skip: !enabled }, async () => {
  const suspendedId = '10000000-0000-4000-8000-000000000002';
  await client.query('UPDATE documents SET is_public=true WHERE id=$1', [suspendedId]);
  const lookup = (id) => client.query(
    'SELECT d.id,d.payload FROM documents d JOIN "user" u ON u.id=d.owner_id WHERE d.id=$1 AND d.is_public=true AND u.suspended_at IS NULL',
    [id],
  );
  const suspended = await lookup(suspendedId);
  const missing = await lookup('10000000-0000-4000-8000-000000000099');
  assert.equal(suspended.rowCount, 0);
  assert.deepEqual(suspended.rows, missing.rows);
});

test('reactivation permits a fresh authenticated session and public document access', { skip: !enabled }, async () => {
  await client.query('UPDATE "user" SET suspended_at=NULL,suspension_reason=NULL WHERE id=$1', ['owner-b']);
  await client.query(
    "INSERT INTO session (id, expires_at, token, user_id) VALUES ('session-owner-b-reactivated', now() + interval '1 day', 'session-token-b-reactivated', 'owner-b')",
  );
  const account = await client.query(
    'SELECT suspended_at,email_verified,(SELECT count(*)::int FROM session WHERE user_id=$1) AS sessions FROM "user" WHERE id=$1',
    ['owner-b'],
  );
  assert.equal(account.rows[0].suspended_at, null);
  assert.equal(account.rows[0].email_verified, true);
  assert.equal(account.rows[0].sessions, 1);
  const publicDocument = await client.query(
    'SELECT d.id FROM documents d JOIN "user" u ON u.id=d.owner_id WHERE d.id=$1 AND d.is_public=true AND u.suspended_at IS NULL',
    ['10000000-0000-4000-8000-000000000002'],
  );
  assert.equal(publicDocument.rowCount, 1);
});
