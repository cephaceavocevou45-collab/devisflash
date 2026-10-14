import { sql } from 'drizzle-orm';
import {
  boolean,
  bigint,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import type { InvoiceDocument } from '@/lib/types';

// Better Auth core tables. Names and properties match its Drizzle adapter.
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  role: text('role').notNull().default('user'),
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  suspensionReason: text('suspension_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check('user_role_check', sql`${table.role} in ('user', 'admin')`)]);

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
}, (table) => [index('session_user_id_idx').on(table.userId)]);

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('account_user_id_idx').on(table.userId)]);

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('verification_identifier_idx').on(table.identifier)]);

// Better Auth's built-in rate-limit storage must be persistent across Vercel instances.
export const rateLimit = pgTable('rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  payload: jsonb('payload').$type<InvoiceDocument>().notNull(),
  status: text('status').notNull().default('Brouillon'),
  isPublic: boolean('is_public').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('documents_status_check', sql`${table.status} in ('Brouillon', 'En attente', 'Approuvé', 'Payé')`),
  index('documents_owner_updated_idx').on(table.ownerId, table.updatedAt),
  unique('documents_id_owner_unique').on(table.id, table.ownerId),
]);

export const documentPayments = pgTable('document_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull().default('XOF'),
  status: text('status').notNull().default('pending'),
  partnerId: text('partner_id').notNull().unique(),
  providerTransactionId: text('provider_transaction_id').unique(),
  method: text('method'),
  performedAt: timestamp('performed_at', { withTimezone: true }),
  receiptNumber: text('receipt_number'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('document_payments_kind_check', sql`${table.kind} in ('creator_unlock', 'customer_invoice')`),
  check('document_payments_amount_check', sql`${table.amount} > 0`),
  check('document_payments_currency_check', sql`${table.currency} = 'XOF'`),
  check('document_payments_status_check', sql`${table.status} in ('pending', 'success', 'failed')`),
  index('document_payments_doc_status_idx').on(table.documentId, table.status, table.createdAt),
  foreignKey({ name: 'document_payments_document_owner_fk', columns: [table.documentId, table.ownerId], foreignColumns: [documents.id, documents.ownerId] }).onDelete('cascade'),
]);

export const paymentWebhookEvents = pgTable('payment_webhook_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  paymentId: uuid('payment_id').references(() => documentPayments.id, { onDelete: 'set null' }),
  transactionId: text('transaction_id'),
  partnerId: text('partner_id'),
  eventType: text('event_type').notNull(),
  signatureValid: boolean('signature_valid').notNull(),
  processingStatus: text('processing_status').notNull(),
  failureReason: text('failure_reason'),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
}, (table) => [
  check('payment_webhook_events_status_check', sql`${table.processingStatus} in ('processed', 'duplicate', 'failed', 'rejected', 'retry', 'unmatched')`),
  index('payment_webhook_events_received_idx').on(table.receivedAt),
  index('payment_webhook_events_transaction_idx').on(table.transactionId),
]);

export const legalAcceptances = pgTable('legal_acceptances', {
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  termsVersion: text('terms_version').notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.userId, table.termsVersion] })]);

export const documentEntitlements = pgTable('document_entitlements', {
  documentId: uuid('document_id').primaryKey().references(() => documents.id, { onDelete: 'cascade' }),
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  paymentId: uuid('payment_id').notNull().unique().references(() => documentPayments.id),
  unlockedAt: timestamp('unlocked_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: 'document_entitlements_document_owner_fk', columns: [table.documentId, table.ownerId], foreignColumns: [documents.id, documents.ownerId] }).onDelete('cascade'),
]);

export const merchantPaymentAccounts = pgTable('merchant_payment_accounts', {
  ownerId: text('owner_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('kkiapay'),
  encryptedKeys: text('encrypted_keys').notNull(),
  sandbox: boolean('sandbox').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check('merchant_payment_provider_check', sql`${table.provider} = 'kkiapay'`)]);

export const apiRateLimits = pgTable('api_rate_limits', {
  keyHash: text('key_hash').primaryKey(),
  windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull(),
  requestCount: integer('request_count').notNull(),
}, (table) => [
  check('api_rate_limit_hash_check', sql`${table.keyHash} ~ '^[a-f0-9]{64}$'`),
  check('api_rate_limit_count_check', sql`${table.requestCount} > 0`),
]);

// Append-only record of privileged administrative actions. Database trigger
// protection is installed by the matching migration.
export const adminAuditLog = pgTable('admin_audit_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  adminId: text('admin_id').notNull().references(() => user.id, { onDelete: 'restrict' }),
  action: text('action').notNull(),
  target: text('target').notNull(),
  reason: text('reason').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('admin_audit_log_reason_check', sql`length(btrim(${table.reason})) > 0`),
  index('admin_audit_log_created_at_idx').on(table.createdAt),
  index('admin_audit_log_admin_created_idx').on(table.adminId, table.createdAt),
]);
