import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests', testMatch: /stock-(unit-ui|pack-templates)\.spec\.ts/, workers: 1,
  use: { baseURL: 'http://127.0.0.1:3187', headless: true, launchOptions: { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' } },
  webServer: { command: 'node E:/cungteamanager/node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3187 --strictPort', url: 'http://127.0.0.1:3187', env: { DEMO_DATA_FILE: '.data/stock-unit-ui-e2e.json' }, reuseExistingServer: false },
})
