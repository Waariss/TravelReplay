import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const production = process.env.REPLAY_PREVIEW === '1'
const url = production ? 'http://localhost:4180' : 'http://localhost:5180'

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 250000,
  expect: { timeout: 12000 },
  use: {
    baseURL: url,
    viewport: { width: 1536, height: 1024 },
    ...(process.env.BROWSER === 'firefox' || process.env.BROWSER === 'webkit'
      ? { browserName: process.env.BROWSER }
      : { channel: existsSync('/usr/bin/google-chrome') ? 'chrome' : undefined }),
  },
  webServer: {
    command: production ? 'npm run preview -- --host localhost --port 4180 --strictPort' : 'npm run dev -- --strictPort',
    url,
    reuseExistingServer: true,
  },
})
