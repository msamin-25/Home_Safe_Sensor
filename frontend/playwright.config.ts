import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');

// A fresh backend + database for every run, on ports that don't clash with `make dev`.
const API_PORT = 8010;
const WEB_PORT = 5174;
const dbDir = join(REPO, '.data', 'e2e');
const db = join(dbDir, 'stillhot-e2e.db');
// Workers re-load this file while the backend is running, so only the main runner process
// (no TEST_WORKER_INDEX) clears the previous run's e2e database. The dev database is never touched.
if (process.env.TEST_WORKER_INDEX === undefined) {
  mkdirSync(dbDir, { recursive: true });
  for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(db + suffix, { force: true });
}

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `../.venv/bin/uvicorn app.main:app --port ${API_PORT}`,
      cwd: '../backend',
      url: `http://localhost:${API_PORT}/healthz`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        STILLHOT_DATABASE_URL: `sqlite:///${db}`,
        STILLHOT_SIM_AUTOSTART: 'false',
        STILLHOT_SEED_DEMO: 'true',
        STILLHOT_CORS_ORIGINS: `["http://localhost:${WEB_PORT}"]`,
        STILLHOT_RATE_LIMIT_PER_MINUTE: '100000',
      },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_API_URL: `http://localhost:${API_PORT}` },
    },
  ],
});
