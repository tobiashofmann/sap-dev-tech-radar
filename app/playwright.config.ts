import { defineConfig, devices } from '@playwright/test'

// Browser tests of the built app, as `vite preview` serves it from ../radar/.
// They need a current conversion and build ("npm run conv" in the repo root,
// then "npm run build" here) - `npm run test:e2e` in the repo root does all
// three steps.
const PORT = 4180

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure'
  },
  projects: [
    // wide enough for the desktop layout (radar and side cards next to each other)
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }
  ],
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    // never test against some other server that happens to be running
    reuseExistingServer: false
  }
})
