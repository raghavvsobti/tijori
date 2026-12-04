import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './specs',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: [['html', { open: 'never' }], ['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8081',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Lets a sandbox with its own pre-installed Chromium (no access to playwright's download CDN)
    // point at it without touching the CI path, which installs browsers the normal way.
    ...(process.env.PW_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox'] } }
      : {}),
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'EXPO_PUBLIC_TIJORI_TEST=1 pnpm --filter mobile exec expo start --web --port 8081', port: 8081, reuseExistingServer: true, timeout: 120_000 },
  projects: [
    { name: 'phone-light', use: { ...devices['iPhone 15'], colorScheme: 'light' } },
    { name: 'phone-dark', use: { ...devices['iPhone 15'], colorScheme: 'dark' } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
