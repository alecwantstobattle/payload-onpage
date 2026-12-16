import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

/**
 * The public demo sandbox suite (`pnpm test:e2e:demo`). It starts its own dev server with
 * `DEMO_MODE=true` on port 3001, so it never reuses the plain dev server the main suite runs
 * against. Stop any other `pnpm dev` in this app first: Next.js allows one dev server per app.
 */
export const DEMO_SERVER_URL = 'http://localhost:3001'

/** Low, so the suite can show the limit without sending hundreds of requests. */
export const DEMO_TEST_RATE_LIMIT = 40

export default defineConfig({
  testDir: './tests/e2e-demo',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'html',
  use: {
    baseURL: DEMO_SERVER_URL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chromium' },
    },
  ],
  webServer: {
    command: 'pnpm dev --port 3001',
    reuseExistingServer: false,
    url: DEMO_SERVER_URL,
    timeout: 300_000,
    env: {
      DEMO_MODE: 'true',
      DEMO_RATE_LIMIT_WRITES: String(DEMO_TEST_RATE_LIMIT),
      DEMO_RATE_LIMIT_WINDOW_SECONDS: '60',
      NEXT_PUBLIC_SERVER_URL: DEMO_SERVER_URL,
    },
  },
})
