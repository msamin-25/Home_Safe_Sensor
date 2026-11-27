import { defineConfig, devices } from '@playwright/test';

// The static production build, served the way a static host (Vercel) serves it: no backend at all.
// `vite preview` falls back to index.html for client-side routes, like the rewrite in vercel.json.
const PORT = 5175;

export default defineConfig({
  testDir: './tests/e2e-demo',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report-demo' }]] : 'list',
  outputDir: 'test-results-demo',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: { VITE_API_URL: '' },
  },
});
