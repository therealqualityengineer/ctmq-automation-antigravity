import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';
import { getStagingOrigin } from './utils/envConfig';

dotenv.config({ path: process.env.ENV_FILE || path.resolve(__dirname, '.env') });

const stagingOrigin = getStagingOrigin();
const isHeadless = process.env.HEADLESS ? process.env.HEADLESS === 'true' : !!process.env.CI;
const configuredRetries =
  process.env.RETRIES !== undefined && process.env.RETRIES !== ''
    ? Number(process.env.RETRIES)
    : process.env.CI
      ? 2
      : 0;
const configuredWorkers =
  process.env.WORKERS !== undefined && process.env.WORKERS !== ''
    ? Number(process.env.WORKERS)
    : 2;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: configuredRetries,
  workers: configuredWorkers,
  timeout: 60000,
  expect: {
    timeout: 10000,
  },
  globalSetup: require.resolve('./utils/globalSetup'),
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['junit', { outputFile: 'test-results/junit.xml' }],
    ['./utils/telemetryReporter.ts'],
  ],
  use: {
    headless: isHeadless,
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
