import { defineConfig } from '@playwright/test'
import { resolve } from 'node:path'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3166',
    headless: true,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'pnpm exec vite --host 127.0.0.1 --port 3166 --strictPort',
    cwd: resolve(import.meta.dirname, '../..'),
    url: 'http://127.0.0.1:3166',
    env: { DEMO_DATA_FILE: '.data/t66-assignment-e2e.json' },
    reuseExistingServer: false,
  },
})
