import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';
import { getStagingOrigin } from './utils/envConfig';

dotenv.config({ path: path.resolve(__dirname, '.env') });

const stagingOrigin = getStagingOrigin();

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 2,
  timeout: 60000,
  expect: {
    timeout: 10000,
  },
  globalSetup: require.resolve('./utils/globalSetup'),
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['./utils/telemetryReporter.ts'],
  ],
  use: {
    headless: false,
    baseURL: stagingOrigin,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 20000,
    navigationTimeout: 60000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
