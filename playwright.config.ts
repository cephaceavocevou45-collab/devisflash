import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  reporter: 'list',
  globalSetup: './tests/e2e/global-setup.mjs',
  use: {
    baseURL: 'http://127.0.0.1:3101',
    ...devices['Desktop Chrome'],
    acceptDownloads: true,
  },
});
