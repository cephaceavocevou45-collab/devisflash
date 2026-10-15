import { devices, expect, test } from '@playwright/test';

test.use({ ...devices['Pixel 7'] });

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
