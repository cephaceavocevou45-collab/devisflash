import 'server-only';
import { adminAuditLog } from '@/lib/db/schema';
import { db } from '@/lib/db';

type AuditWriter = Pick<typeof db, 'insert'>;

export type AdminAuditInput = {
  adminId: string;
  action: string;
  target: string;
  reason: string;
  ipAddress?: string | null;
  userAgent?: string | null;
};

/** Internal append-only writer. Call with the surrounding transaction executor. */
export async function writeAdminAudit(executor: AuditWriter, input: AdminAuditInput) {
  const reason = input.reason.trim();
  if (!reason) throw new Error('An audit reason is required');

  await executor.insert(adminAuditLog).values({
    adminId: input.adminId,
    action: input.action,
    target: input.target,
    reason,
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ?? null,
  });
}
