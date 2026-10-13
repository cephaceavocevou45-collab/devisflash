import { devices, expect, test } from '@playwright/test';

test.use({ ...devices['Pixel 7'] });

test('création → paiement sandbox simulé → téléchargement PDF', async ({ page }) => {
  await page.addInitScript(() => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-devisflash-auth-token', JSON.stringify({
      access_token: 'e2e-access-token', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600,
      refresh_token: 'e2e-refresh-token', user: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'sandbox@example.test' },
    }));
  });

  await page.route('https://devisflash.supabase.co/auth/v1/user**', route => route.fulfill({ json: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'sandbox@example.test' } }));
  await page.route('**/api/legal/acceptance', route => route.request().method() === 'GET'
    ? route.fulfill({ json: { accepted: false, version: '2026-10-13-v1' } })
    : route.fulfill({ json: { accepted: true, version: '2026-10-13-v1' } }));
  await page.route('**/api/documents', route => route.fulfill({ json: { ok: true, id: '11111111-1111-4111-8111-111111111111' } }));
  await page.route('**/api/payments/unlock', route => route.request().method() === 'POST'
    ? route.fulfill({ json: { unlocked: false, documentId: '11111111-1111-4111-8111-111111111111', intentId: '22222222-2222-4222-8222-222222222222', partnerId: 'e2e-sandbox', amount: 200, currency: 'XOF', publicKey: 'sandbox-key', sandbox: true } })
    : route.fulfill({ json: { ok: true, documentId: '11111111-1111-4111-8111-111111111111', receiptNumber: 'DF-E2E-SANDBOX' } }));
  await page.route('https://cdn.kkiapay.me/k.js', route => route.fulfill({ contentType: 'application/javascript', body: `window.addSuccessListener=(callback)=>window.__kkiapaySuccess=callback;window.addFailedListener=()=>{};window.openKkiapayWidget=()=>setTimeout(()=>window.__kkiapaySuccess({transactionId:'e2e-sandbox-transaction'}),20);` }));

  await page.goto('/create');
  await page.getByLabel('Nom de l’entreprise *').fill('Macevo Studio');
  await page.getByLabel('Téléphone *').fill('+229 0157179683');
  await page.getByLabel('Nom du client *').fill('Client Sandbox');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByLabel('Désignation').fill('Création de logo');
  await page.getByLabel('Prix unitaire FCFA').fill('25000');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.locator('.df-accept-terms').click({ position: { x: 7, y: 8 }, force: true });
  await expect(page.getByRole('button', { name: 'Payer pour débloquer' })).toBeEnabled();
  await page.getByRole('button', { name: 'Payer pour débloquer' }).click();
  await page.getByRole('button', { name: 'Payer avec KKiaPay' }).click();
  await expect(page.getByText(/Paiement DEVISFLASH vérifié/)).toBeVisible();
  const downloadPromise = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Télécharger le PDF' }).first().click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/Devis-.*\.pdf/i);
});

test('contrôle mobile 360 px : aperçu visible, cibles tactiles et aucune largeur excédentaire', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/create');
  await expect(page.getByText('Aperçu en direct')).toBeVisible();
  const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  const buttons = await page.locator('button:visible').evaluateAll(elements => elements.map(element => {
    const rect = element.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }));
  expect(buttons.filter(button => button.width > 0 && button.height > 0).every(button => button.height >= 44 && button.width >= 44)).toBe(true);
});
