import { devices, expect, test } from '@playwright/test';

test.use({ ...devices['Pixel 7'] });

const e2eDocumentId = '11111111-1111-4111-8111-111111111111';

async function signInAsVerifiedTestAccount(page: import('@playwright/test').Page) {
  const secret = process.env.DEVISFLASH_E2E_SESSION_SECRET;
  if (!secret) throw new Error('E2E server did not provide its temporary verified-session credential.');
  await page.context().addCookies([{
    name: 'devisflash-e2e-session', value: secret,
    url: 'http://127.0.0.1:3101', httpOnly: true, sameSite: 'Lax',
  }]);
  await page.route('**/api/auth/get-session', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      session: { id: 'e2e-verified-session', userId: 'e2e-verified-user', expiresAt: new Date(Date.now() + 60_000).toISOString() },
      user: { id: 'e2e-verified-user', name: 'Compte E2E vérifié', email: 'e2e@example.test', emailVerified: true },
    }),
  }));
  await page.route('**/api/legal/acceptance', route => route.fulfill({
    status: route.request().method() === 'POST' ? 200 : 200,
    contentType: 'application/json',
    body: JSON.stringify(route.request().method() === 'POST' ? { accepted: true, version: '2026-10-13-v1' } : { accepted: false, version: '2026-10-13-v1' }),
  }));
  await page.route('**/api/documents', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: e2eDocumentId }),
  }));
  await page.route(`**/api/documents/${e2eDocumentId}/entitlement`, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ unlocked: false }),
  }));
  await page.route('https://cdn.kkiapay.me/k.js', route => route.fulfill({
    status: 200, contentType: 'application/javascript',
    body: `window.addSuccessListener = callback => { window.__e2eKkiapaySuccess = callback; };
window.addFailedListener = callback => { window.__e2eKkiapayFailure = callback; };
window.openKkiapayWidget = () => {};`,
  }));
  await page.addInitScript(() => {
    (window as Window & { __e2eClipboardWrites?: number }).__e2eClipboardWrites = 0;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async () => { (window as Window & { __e2eClipboardWrites?: number }).__e2eClipboardWrites!++; },
    } });
  });
}

async function fillDocumentAndReachSend(page: import('@playwright/test').Page) {
  await page.goto('/create', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Créer un document' })).toBeVisible();
  await page.getByLabel('Nom de l’entreprise *').fill('Macevo Studio');
  await page.getByLabel('Téléphone *').fill('+2290157179683');
  await page.getByLabel('Nom du client *').fill('Client E2E');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByLabel('Désignation').fill('Création de site web');
  await page.getByLabel('Prix unitaire FCFA').fill('25000');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('heading', { name: 'Votre document est prêt' })).toBeVisible();
  const checkbox = page.locator('.df-accept-terms input');
  if (!(await checkbox.isChecked())) await page.locator('.df-accept-terms span').click();
  await expect(checkbox).toBeChecked();
}

async function mockUnlockPreparation(page: import('@playwright/test').Page) {
  await page.route('**/api/payments/unlock', async route => {
    if (route.request().method() === 'POST') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        unlocked: false, documentId: e2eDocumentId, intentId: '22222222-2222-4222-8222-222222222222',
        partnerId: 'e2e-sandbox', amount: 500, currency: 'XOF', publicKey: 'sandbox-key', sandbox: true,
      }) });
      return;
    }
    await route.fallback();
  });
}

test('un visiteur passe par la création de compte avant d’accéder à la création', async ({ page }) => {
  await page.route('**/api/auth/sign-up/email', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ token: null, user: { id: 'e2e-user', name: 'Compte Démo', email: 'demo@example.test', emailVerified: false } }),
  }));

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: 'Créer mon premier devis gratuitement' }).click();
  await expect(page).toHaveURL(/\/signup\?/);
  expect(new URL(page.url()).searchParams.get('next')).toBe('/create');
  await page.getByLabel('Nom complet').fill('Compte Démo');
  await page.getByLabel('Adresse e-mail').fill('demo@example.test');
  await page.getByLabel('Mot de passe', { exact: true }).fill('Password-demo-123!');
  await page.getByLabel('Confirmer le mot de passe').fill('Password-demo-123!');
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByText(/Votre compte est créé/)).toBeVisible();

  await page.goto('/create', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/signup\?/);
  await expect(page.getByLabel('Nom complet')).toBeVisible();
});

test('le header affiche les actions du compte déjà connecté', async ({ page }) => {
  let sessionRequestIntercepted = false;
  await page.route('**/api/auth/get-session', async route => {
    sessionRequestIntercepted = true;
    await route.fulfill({
      // Better Auth's client calls /api/auth/get-session. This flag makes the
      // test fail clearly if the simulated session stops reaching the client.
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        session: { id: 'session-demo', userId: 'user-demo', expiresAt: new Date(Date.now() + 60_000).toISOString() },
        user: { id: 'user-demo', name: 'Compte Démo', email: 'demo@example.test', emailVerified: true },
      }),
    });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  const mobileNavigation = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(mobileNavigation.getByRole('link', { name: 'Nouveau document' })).toBeVisible();
  await expect(mobileNavigation.getByRole('link', { name: 'Mon espace' })).toBeVisible();
  expect(sessionRequestIntercepted).toBe(true);
  await expect(mobileNavigation.getByRole('link', { name: 'Se connecter' })).toHaveCount(0);
});

test('contrôle mobile 360 px : un visiteur est envoyé à l’inscription sans scroll horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/create', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/signup\?/);
  await expect(page.getByLabel('Adresse e-mail')).toBeVisible();
  const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
  const submit = await page.getByRole('button', { name: 'Créer mon compte' }).boundingBox();
  expect(submit?.height).toBeGreaterThanOrEqual(44);
});

test('back-office : styles et commandes utilisables à 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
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

test('visiteur non connecté : /create redirige vers /signup?next=/create', async ({ page }) => {
  await page.goto('/create', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/signup\?/);
  expect(new URL(page.url()).searchParams.get('next')).toBe('/create');
});

test('session vérifiée Pixel 7 : le PDF se télécharge seulement après confirmation serveur du paiement sandbox', async ({ page }) => {
  await signInAsVerifiedTestAccount(page);
  await mockUnlockPreparation(page);

  let confirmationStarted = false;
  let releaseConfirmation!: () => void;
  const confirmationGate = new Promise<void>(resolve => { releaseConfirmation = resolve; });
  await page.route('**/api/payments/unlock', async route => {
    if (route.request().method() !== 'PUT') return route.fallback();
    confirmationStarted = true;
    await confirmationGate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, documentId: e2eDocumentId, receiptNumber: 'DF-E2E-SANDBOX' }) });
  });

  await fillDocumentAndReachSend(page);
  const downloads: import('@playwright/test').Download[] = [];
  page.on('download', download => downloads.push(download));
  await page.getByRole('button', { name: 'Payer puis télécharger le PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Finaliser le document' })).toBeVisible();
  await page.getByRole('button', { name: 'Payer avec KKiaPay' }).click();
  await expect.poll(() => page.evaluate(() => typeof (window as Window & { __e2eKkiapaySuccess?: unknown }).__e2eKkiapaySuccess)).toBe('function');
  await page.evaluate(() => (window as Window & { __e2eKkiapaySuccess?: (data: { transactionId: string }) => void }).__e2eKkiapaySuccess?.({ transactionId: 'sandbox-tx-confirmed' }));
  await expect.poll(() => confirmationStarted).toBe(true);
  await expect.poll(() => downloads.length).toBe(0);
  const downloadPromise = page.waitForEvent('download');
  releaseConfirmation();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^Devis-.*\.pdf$/);
  expect(downloads).toHaveLength(1);
  await expect(page.getByText(/Paiement vérifié/)).toBeVisible();
});

for (const action of ['télécharger le PDF', 'copier le lien public', 'partager sur WhatsApp'] as const) {
  for (const outcome of ['annulé', 'échoué'] as const) {
    test(`paiement ${outcome} : aucun ${action}, aucune copie ni partage WhatsApp`, async ({ page }) => {
      await signInAsVerifiedTestAccount(page);
      await mockUnlockPreparation(page);
      let confirmationRequests = 0;
      await page.route('**/api/payments/unlock', async route => {
        if (route.request().method() !== 'PUT') return route.fallback();
        confirmationRequests++;
        await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Paiement sandbox refusé' }) });
      });
      const whatsappUrls: string[] = [];
      page.context().on('page', popup => popup.on('framenavigated', frame => {
        if (frame.url().startsWith('https://wa.me/')) whatsappUrls.push(frame.url());
      }));
      let downloads = 0;
      page.on('download', () => { downloads++; });

      await fillDocumentAndReachSend(page);
      const buttonName = `Payer puis ${action}`;
      await page.getByRole('button', { name: buttonName }).click();
      await expect(page.getByRole('heading', { name: 'Finaliser le document' })).toBeVisible();
      if (outcome === 'annulé') {
        await page.getByRole('button', { name: 'Annuler' }).click();
      } else {
        await page.getByRole('button', { name: 'Payer avec KKiaPay' }).click();
        await expect.poll(() => page.evaluate(() => typeof (window as Window & { __e2eKkiapayFailure?: unknown }).__e2eKkiapayFailure)).toBe('function');
        await page.evaluate(() => (window as Window & { __e2eKkiapayFailure?: () => void }).__e2eKkiapayFailure?.());
        await expect(page.getByText(/Paiement non confirmé/)).toBeVisible();
      }
      await expect.poll(() => downloads).toBe(0);
      await expect.poll(() => page.evaluate(() => (window as Window & { __e2eClipboardWrites?: number }).__e2eClipboardWrites)).toBe(0);
      expect(whatsappUrls).toHaveLength(0);
      // KKiaPay failure and explicit cancellation both stop before server-side confirmation.
      expect(confirmationRequests).toBe(0);
      await expect(page.getByRole('heading', { name: 'Finaliser le document' })).toHaveCount(0);
    });
  }
}
