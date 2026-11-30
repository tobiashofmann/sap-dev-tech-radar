import { defineConfig, devices } from '@playwright/test'
import { basePath } from './basePath.ts'

// Browser tests of the built app, as `vite preview` serves it from ../radar/.
// They need a current conversion and build ("npm run conv" in the repo root,
// then "npm run build" here) - `npm run test:e2e` in the repo root does all
// three steps. If the build used RADAR_BASE_PATH (as the deploy does), set it
// for the tests too.
const PORT = 4180
const APP_URL = `http://localhost:${PORT}${basePath()}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    // ends with a slash: the tests navigate relative to it ("./changes")
    baseURL: APP_URL,
    trace: 'retain-on-failure'
  },
  projects: [
    // wide enough for the desktop layout (radar and side cards next to each other)
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }
  ],
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: APP_URL,
    // never test against some other server that happens to be running
    reuseExistingServer: false
  }
})
