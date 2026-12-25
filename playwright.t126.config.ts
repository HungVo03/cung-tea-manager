import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  testMatch: 'stock-templates.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3216',
    headless: true,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3216 --strictPort',
    url: 'http://127.0.0.1:3216',
    env: { DEMO_DATA_FILE: '.data/e2e-t126.json' },
    reuseExistingServer: false,
    timeout: 30000,
  },
})
