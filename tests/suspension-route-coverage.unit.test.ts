import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const guardedSurfaces = [
  ['app/dashboard/page.tsx', /getAuthSession\s*\(/],
  ['app/settings/paiements/page.tsx', /getAuthSession\s*\(/],
  ['app/admin/page.tsx', /requireAdmin\s*\(/],
  ['app/api/account/route.ts', /getAuthSession\s*\(/],
  ['app/api/documents/route.ts', /getAuthSession\s*\(/],
  ['app/api/documents/[id]/route.ts', /getAuthSession\s*\(/],
  ['app/api/documents/[id]/entitlement/route.ts', /getAuthSession\s*\(/],
  ['app/api/storage/logo/route.ts', /getAuthSession\s*\(/],
  ['app/api/logos/[id]/route.ts', /getAuthSession\s*\(/],
  ['app/api/payments/unlock/route.ts', /getAuthSession\s*\(/],
  ['app/api/legal/acceptance/route.ts', /getAuthSession\s*\(/],
  ['app/api/merchant-account/route.ts', /getAuthSession\s*\(/],
  ['app/api/admin/overview/route.ts', /requireAdmin\s*\(/],
  ['app/api/admin/payments/route.ts', /requireAdmin\s*\(/],
  ['app/api/admin/payments/export/route.ts', /requireAdmin\s*\(/],
  ['app/api/admin/payments/manual-unlock/route.ts', /requireAdmin\s*\(/],
  ['app/api/admin/users/route.ts', /requireAdmin\s*\(/],
  ['app/api/admin/users/[id]/suspension/route.ts', /requireAdmin\s*\(/],
  ['app/api/admin/webhooks/route.ts', /requireAdmin\s*\(/],
] as const;

describe('authenticated surfaces use the central suspension gate', () => {
  it.each(guardedSurfaces)('%s delegates access to the session or admin gate', (file, guard) => {
    const source = readFileSync(resolve(process.cwd(), file), 'utf8');
    expect(source).toMatch(guard);
  });
});
