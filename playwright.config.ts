import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3100',
    headless: true,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'pnpm exec vite --host 127.0.0.1 --port 3100 --strictPort',
    url: 'http://127.0.0.1:3100',
    env: { DEMO_DATA_FILE: '.data/e2e.json' },
    reuseExistingServer: false,
  },
})
