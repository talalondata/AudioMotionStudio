import { defineConfig } from '@playwright/test';

const port = Number(process.env.STUDIO_TEST_PORT || 4173);
const baseURL = "http://127.0.0.1:" + port;

export default defineConfig({
  testDir: 'tests/browser',
  timeout: 45000,
  use: {
    baseURL,
    channel: process.env.STUDIO_BROWSER_CHANNEL || undefined,
  },
  webServer: {
    command: 'node tests/browser/preview.mjs',
    url: baseURL,
    reuseExistingServer: false,
  },
});


