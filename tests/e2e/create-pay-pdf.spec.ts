import { devices, expect, test } from '@playwright/test';

test.use({ ...devices['Pixel 7'] });

test('création → paiement sandbox simulé → téléchargement PDF', async ({ page }) => {
  await page.route('**/api/legal/acceptance', route => route.request().method() === 'GET'
    ? route.fulfill({ json: { accepted: false, version: '2026-10-13-v1' } })
    : route.fulfill({ json: { accepted: true, version: '2026-10-13-v1' } }));
  await page.route('**/api/documents', route => route.fulfill({ json: { ok: true, id: '11111111-1111-4111-8111-111111111111' } }));
  await page.route('**/api/payments/unlock', route => route.request().method() === 'POST'
    ? route.fulfill({ json: { unlocked: false, documentId: '11111111-1111-4111-8111-111111111111', intentId: '22222222-2222-4222-8222-222222222222', partnerId: 'e2e-sandbox', amount: 200, currency: 'XOF', publicKey: 'sandbox-key', sandbox: true } })
    : route.fulfill({ json: { ok: true, documentId: '11111111-1111-4111-8111-111111111111', receiptNumber: 'DF-E2E-SANDBOX' } }));
  await page.route('https://cdn.kkiapay.me/k.js', route => route.fulfill({ contentType: 'application/javascript', body: `window.addSuccessListener=(callback)=>window.__kkiapaySuccess=callback;window.addFailedListener=()=>{};window.openKkiapayWidget=()=>setTimeout(()=>window.__kkiapaySuccess({transactionId:'e2e-sandbox-transaction'}),20);` }));

  const pageResponse = await page.goto('/create');
  const csp = pageResponse?.headers()['content-security-policy'] || '';
  expect(csp).toContain('https://cdn.kkiapay.me');
  expect(csp).toContain('https://*.kkiapay.me');
  expect(csp).toContain('frame-src');
  expect(csp).toContain('https://*.r2.cloudflarestorage.com');
  expect(pageResponse?.headers()['x-frame-options']).toBe('DENY');
  expect(pageResponse?.headers()['x-content-type-options']).toBe('nosniff');
  expect(pageResponse?.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
  await page.getByLabel('Nom de l’entreprise *').fill('Macevo Studio');
  await page.getByLabel('Téléphone *').fill('+229 0157179683');
  await page.getByLabel('Nom du client *').fill('Client Sandbox');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByText('ÉTAPE 2 SUR 4 · ITEMS')).toBeVisible({ timeout: 5_000 });
  await page.getByLabel('Désignation').fill('Création de logo');
  await page.getByLabel('Prix unitaire FCFA').fill('25000');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByText('Toute personne disposant du lien peut consulter ce document.')).toBeVisible();
  const termsResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/legal/acceptance' && response.request().method() === 'POST');
  await page.locator('.df-accept-terms').click();
  await expect(page.locator('.df-accept-terms input[type="checkbox"]')).toBeChecked();
  expect((await termsResponse).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Payer pour débloquer' })).toBeEnabled();
  await page.getByRole('button', { name: 'Payer pour débloquer' }).click();
  await page.getByRole('button', { name: 'Payer avec KKiaPay' }).click();
  await expect(page.getByText(/Paiement DEVISFLASH vérifié/)).toBeVisible();
  const downloadPromise = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Télécharger le PDF' }).first().click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/Devis-.*\.pdf/i);
  await page.goto('/confidentialite');
  await expect(page.getByText('Toute personne disposant du lien peut consulter ce document.', { exact: false })).toBeVisible();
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

test('back-office : styles et commandes utilisables à 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/create');
  await page.evaluate(() => {
    document.body.innerHTML = `<main class="df-admin-page"><section class="df-admin-content">
      <div class="df-admin-kpis"><article><small>Revenus</small></article></div>
      <section class="df-admin-panel df-admin-payments"><div class="df-admin-payment-filters">
        <label>Recherche<div class="df-admin-search"><input aria-label="Recherche paiement"></div></label>
        <label>Statut<select aria-label="Statut"><option>Tous</option></select></label>
        <label>Du<input aria-label="Du" type="date"></label><label>Au<input aria-label="Au" type="date"></label>
      </div><div class="df-admin-table-wrap"><table class="df-admin-table df-admin-payment-table"><tbody><tr><td>Transaction de test</td></tr></tbody></table></div>
      <div class="df-admin-pagination"><span>1–1 sur 1</span><div><button class="df-btn df-outline">Précédent</button><button class="df-btn df-outline">Suivant</button></div></div></section>
      <section class="df-admin-panel df-admin-users-panel"><div class="df-admin-user-search"><label>Utilisateur</label><div class="df-admin-search"><input aria-label="Recherche utilisateur"></div></div></section>
    </section></main>`;
  });
  const layout = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const table = document.querySelector('.df-admin-table-wrap') as HTMLElement;
    const controls = Array.from(document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('.df-admin-payment-filters input, .df-admin-payment-filters select, .df-admin-user-search input, .df-admin-pagination button'));
    return { viewport, documentWidth: document.documentElement.scrollWidth, tableWidth: table.clientWidth, tableContentWidth: table.scrollWidth, overflowX: getComputedStyle(table).overflowX, controlSizes: controls.map(control => ({ width: control.getBoundingClientRect().width, height: control.getBoundingClientRect().height })) };
  });
  expect(layout.viewport).toBe(360);
  expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewport);
  expect(layout.overflowX).toBe('auto');
  expect(layout.tableContentWidth).toBeGreaterThan(layout.tableWidth);
  expect(layout.controlSizes.length).toBeGreaterThan(0);
  expect(layout.controlSizes.every(control => control.width >= 44 && control.height >= 44)).toBe(true);
});
