import dotenv from 'dotenv';
import path from 'path';
import { getStagingOrigin } from './utils/envConfig';
import {
  REPORT_JUNIT_FILE,
  createMonocartOptions
} from './utils/monocartReport';

dotenv.config({ path: process.env.ENV_FILE || path.resolve(__dirname, '.env') });

const stagingOrigin = getStagingOrigin();

/**
 * Phase 9.2 — Unified Playwright Blob Report Merger Config (`merge.config.ts`)
 *
 * Used after parallel sharded runs (`PW_BLOB_REPORT=true`) to combine all shard
 * `.zip` blob reports under `./blob-report` into a single unified Monocart HTML,
 * Agent Markdown/JSON summary, JUnit XML, and Playwright HTML report:
 *
 *   npx playwright merge-reports --config=merge.config.ts ./blob-report
 */
export default {
  reporter: [
    ['list'],
    ['monocart-reporter', createMonocartOptions(stagingOrigin)],
    ['junit', { outputFile: REPORT_JUNIT_FILE }],
    ['html', { outputFolder: 'playwright-merged-report', open: 'never' }],
    ['json', { outputFile: 'reports/merged-results.json' }]
  ]
};
