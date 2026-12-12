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

const useBlobReporter = process.env.PW_BLOB_REPORT === 'true';
const blobOutputDir = process.env.PW_BLOB_DIR || 'blob-report';
const skipAuthSetup = process.env.SKIP_AUTH_SETUP === 'true';

const reporters: any[] = useBlobReporter
  ? [
      ['list'],
      ['blob', { outputDir: blobOutputDir }],
      ['./utils/telemetryReporter.ts'],
    ]
  : [
      ['list'],
      ['monocart-reporter', createMonocartOptions(stagingOrigin)],
      ['junit', { outputFile: REPORT_JUNIT_FILE }],
      ['./utils/telemetryReporter.ts'],
    ];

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
  reporter: reporters,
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
      name: 'setup',
      testMatch: /setup\/.*\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium',
      testIgnore: /setup\/.*\.setup\.ts/,
      dependencies: skipAuthSetup ? [] : ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
