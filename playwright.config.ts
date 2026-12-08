import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';
import { getStagingOrigin } from './utils/envConfig';
import {
  REPORT_ARTIFACTS_DIR,
  REPORT_JUNIT_FILE,
  createMonocartOptions,
} from './utils/monocartReport';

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
  outputDir: `./${REPORT_ARTIFACTS_DIR}`,
  globalSetup: require.resolve('./utils/globalSetup'),
  reporter: [
    ['list'],
    ['monocart-reporter', createMonocartOptions(stagingOrigin)],
    ['junit', { outputFile: REPORT_JUNIT_FILE }],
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
