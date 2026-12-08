import fs from 'fs';
import path from 'path';
import type { Helper, MonocartReporterOptions } from 'monocart-reporter';

export const REPORT_DIR = 'reports';
export const REPORT_HTML_FILE = `${REPORT_DIR}/index.html`;
export const REPORT_ARTIFACTS_DIR = `${REPORT_DIR}/artifacts`;
export const REPORT_JUNIT_FILE = `${REPORT_DIR}/junit.xml`;
export const REPORT_SUMMARY_MD = `${REPORT_DIR}/test-summary.md`;
export const REPORT_SUMMARY_JSON = `${REPORT_DIR}/test-summary.json`;

interface MonocartAttachment {
  name?: string;
  contentType?: string;
  path?: string;
  retry?: number;
}

interface MonocartStep {
  type?: string;
  title?: string;
  location?: string;
  duration?: number;
  errors?: string[];
  subs?: MonocartStep[];
}

interface MonocartRow {
  type?: string;
  suiteType?: string;
  caseType?: 'passed' | 'failed' | 'flaky' | 'skipped' | string;
  title?: string;
  location?: string;
  status?: string;
  outcome?: string;
  duration?: number;
  retry?: number;
  tags?: string[];
  errors?: string[];
  attachments?: MonocartAttachment[];
  subs?: MonocartRow[];
}

export interface AgentFailureEntry {
  index: number;
  title: string;
  suite: string;
  spec: string;
  tags: string[];
  status: string;
  retries: number;
  durationMs: number;
  category: string;
  failedSteps: Array<{ title: string; location?: string }>;
  reason: string;
  stackTrace: string[];
  attachments: Array<{ name: string; contentType: string; path: string }>;
}

export interface AgentPassedEntry {
  title: string;
  spec: string;
  suite: string;
  tags: string[];
  durationMs: number;
}

export interface AgentSkippedEntry {
  title: string;
  spec: string;
  suite: string;
}

export interface AgentReportSummary {
  reportName: string;
  overallStatus: 'PASSED' | 'FAILED';
  generatedAt: string;
  environment: string;
  runSource: string;
  branch: string;
  buildUrl?: string;
  durationMs: number;
  durationFormatted: string;
  counts: {
    total: number;
    passed: number;
    failed: number;
    flaky: number;
    skipped: number;
    passRatePercent: number;
  };
  reportFiles: {
    html: string;
    json: string;
    summaryMd: string;
    summaryJson: string;
    junit: string;
  };
  failures: AgentFailureEntry[];
  flakyTests: AgentFailureEntry[];
  passedTests: AgentPassedEntry[];
  skippedTests: AgentSkippedEntry[];
}

// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\u001b\[[0-9;]*[a-zA-Z]/g;

function stripAnsi(input: string): string {
  return input.replace(ANSI_PATTERN, '').replace(/\r\n/g, '\n').trim();
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const remSec = (seconds % 60).toFixed(1);
  return `${mins}m ${remSec}s`;
}

function classifyFailure(cleanError: string): string {
  // Only classify based on the error message & call log (exclude source snippet lines)
  const errorCore = cleanError
    .split('\n')
    .filter((line) => !/^\s*[>]?\s*\d+\s*\|/.test(line))
    .join('\n');
  const lower = errorCore.toLowerCase();

  if (
    lower.includes('net::err_') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('navigation timeout') ||
    (/\bpage\.goto\b/.test(lower) && lower.includes('timeout'))
  ) {
    return 'Navigation / Network Error';
  }

  if (
    lower.includes('expect(') ||
    lower.includes('expected:') ||
    lower.includes('received:') ||
    lower.includes('expected string:') ||
    lower.includes('expected pattern:') ||
    lower.includes('tobevisible') ||
    lower.includes('tohavetext') ||
    lower.includes('tohaveurl') ||
    lower.includes('toequal')
  ) {
    return 'Assertion Mismatch';
  }

  if (
    lower.includes('strict mode violation') ||
    lower.includes('waiting for locator') ||
    lower.includes('element is not visible') ||
    lower.includes('element is not attached') ||
    lower.includes('intercepts pointer events') ||
    (lower.includes('timeout') && (lower.includes('locator') || lower.includes('selector')))
  ) {
    return 'Element / Locator Timeout';
  }

  if (
    lower.includes('apiresponse') ||
    lower.includes('status code') ||
    /\bhttp\s*[45]\d{2}\b/i.test(cleanError) ||
    /\bstatus\s*(?:was\s*)?[45]\d{2}\b/i.test(cleanError)
  ) {
    return 'API / HTTP Error';
  }

  if (lower.includes('test timeout of') || lower.includes('timed out')) {
    return 'Test Timeout';
  }

  return 'Test / Runtime Error';
}

function parseErrorText(rawErrors: string[] | undefined): {
  reason: string;
  stackTrace: string[];
  fullClean: string;
} {
  if (!rawErrors || rawErrors.length === 0) {
    return {
      reason: 'No error message captured (check Playwright trace/screenshot in artifacts).',
      stackTrace: [],
      fullClean: '',
    };
  }

  // Deduplicate identical errors across retries while preserving order
  const uniqueClean = Array.from(
    new Set(rawErrors.map((e) => stripAnsi(String(e))).filter(Boolean))
  );
  // Use the latest attempt error as the primary failure reason
  const primary = uniqueClean[uniqueClean.length - 1] || uniqueClean[0];
  const lines = primary.split('\n');

  const stackStartIdx = lines.findIndex((line) => /^\s+at\s+/.test(line));
  const reasonLines = stackStartIdx === -1 ? lines : lines.slice(0, stackStartIdx);
  const rawStackLines = stackStartIdx === -1 ? [] : lines.slice(stackStartIdx);

  // Trim overly verbose reason blocks while keeping Expected/Received & Call log
  const trimmedReason = reasonLines.slice(0, 24).join('\n').trim();

  // Prioritize repository stack frames so agents jump straight to actionable lines
  const allFrames = rawStackLines
    .map((l) => l.trim())
    .filter((l) => l.startsWith('at '));
  const repoFrames = allFrames.filter(
    (frame) =>
      !frame.includes('node_modules') &&
      /(tests|pages|fixtures|utils|test-data|scripts)[/\\]/.test(frame)
  );
  const stackTrace = (repoFrames.length > 0 ? repoFrames : allFrames).slice(0, 8);

  return {
    reason: trimmedReason || primary.slice(0, 600),
    stackTrace,
    fullClean: primary,
  };
}

function collectStepErrors(subs: MonocartStep[] | undefined): string[] {
  if (!Array.isArray(subs) || subs.length === 0) return [];
  const collected: string[] = [];

  const visit = (steps: MonocartStep[]) => {
    for (const step of steps) {
      if (Array.isArray(step.errors) && step.errors.length > 0) {
        collected.push(...step.errors);
      }
      if (Array.isArray(step.subs) && step.subs.length > 0) {
        visit(step.subs);
      }
    }
  };

  visit(subs);
  return collected;
}

function extractLeafFailingSteps(
  subs: MonocartStep[] | undefined
): Array<{ title: string; location?: string }> {
  if (!Array.isArray(subs) || subs.length === 0) return [];
  const results: Array<{ title: string; location?: string }> = [];

  const visit = (steps: MonocartStep[]) => {
    for (const step of steps) {
      const hasError = Array.isArray(step.errors) && step.errors.length > 0;
      const childFailing = step.subs ? extractLeafFailingSteps(step.subs) : [];

      if (childFailing.length > 0) {
        results.push(...childFailing);
      } else if (hasError && step.title) {
        results.push({
          title: stripAnsi(step.title),
          location: step.location || undefined,
        });
      }
    }
  };

  visit(subs);

  // Deduplicate by title + location
  const seen = new Set<string>();
  return results.filter((s) => {
    const key = `${s.title}|${s.location || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function extractTags(item: MonocartRow, ancestors: string[]): string[] {
  const tagSet = new Set<string>();

  if (Array.isArray(item.tags)) {
    for (const tag of item.tags) {
      const normalized = tag.startsWith('@') ? tag : `@${tag}`;
      tagSet.add(normalized);
    }
  }

  const combinedTitles = [item.title || '', ...ancestors].join(' ');
  const matches = combinedTitles.match(/@[A-Za-z0-9_-]+/g) || [];
  for (const m of matches) {
    tagSet.add(m);
  }

  return Array.from(tagSet);
}

function normalizeAttachments(
  attachments: MonocartAttachment[] | undefined
): Array<{ name: string; contentType: string; path: string }> {
  if (!Array.isArray(attachments)) return [];
  return attachments
    .filter((a) => Boolean(a.path))
    .map((a) => {
      const rel = String(a.path).replace(/^\.\//, '');
      const fullRelative = rel.startsWith(`${REPORT_DIR}/`) ? rel : `${REPORT_DIR}/${rel}`;
      return {
        name: a.name || path.basename(rel),
        contentType: a.contentType || 'application/octet-stream',
        path: fullRelative,
      };
    });
}

function collectCases(rows: MonocartRow[] | undefined): {
  failures: AgentFailureEntry[];
  flakyTests: AgentFailureEntry[];
  passedTests: AgentPassedEntry[];
  skippedTests: AgentSkippedEntry[];
} {
  const failures: AgentFailureEntry[] = [];
  const flakyTests: AgentFailureEntry[] = [];
  const passedTests: AgentPassedEntry[] = [];
  const skippedTests: AgentSkippedEntry[] = [];

  const walk = (nodes: MonocartRow[] | undefined, suiteTrail: string[], currentFile: string) => {
    if (!Array.isArray(nodes)) return;

    for (const node of nodes) {
      if (node.type === 'suite') {
        const nextFile =
          node.suiteType === 'file' && node.title ? node.title : currentFile;
        const nextTrail =
          node.suiteType === 'describe' && node.title
            ? [...suiteTrail, node.title]
            : suiteTrail;
        walk(node.subs, nextTrail, nextFile);
        continue;
      }

      if (node.type !== 'case') continue;

      const spec = node.location || currentFile || 'unknown';
      const suite = suiteTrail.join(' > ') || currentFile || 'root';
      const title = node.title || 'Unnamed Test';
      const tags = extractTags(node, suiteTrail);
      const durationMs = Number(node.duration || 0);
      const caseType = node.caseType || (node.status === 'passed' ? 'passed' : 'failed');

      if (caseType === 'failed' || caseType === 'flaky') {
        const topLevelErrors = Array.isArray(node.errors) ? node.errors : [];
        const stepErrors = collectStepErrors(node.subs as MonocartStep[] | undefined);
        const combinedErrors = topLevelErrors.length > 0 ? topLevelErrors : stepErrors;
        const parsed = parseErrorText(combinedErrors);
        const entry: AgentFailureEntry = {
          index: caseType === 'failed' ? failures.length + 1 : flakyTests.length + 1,
          title,
          suite,
          spec,
          tags,
          status: node.status || caseType,
          retries: Number(node.retry || 0),
          durationMs,
          category: classifyFailure(parsed.fullClean),
          failedSteps: extractLeafFailingSteps(node.subs as MonocartStep[] | undefined),
          reason: parsed.reason,
          stackTrace: parsed.stackTrace,
          attachments: normalizeAttachments(node.attachments),
        };

        if (caseType === 'failed') {
          failures.push(entry);
        } else {
          flakyTests.push(entry);
        }
      } else if (caseType === 'skipped') {
        skippedTests.push({ title, spec, suite });
      } else {
        passedTests.push({ title, spec, suite, tags, durationMs });
      }
    }
  };

  walk(rows, [], '');
  return { failures, flakyTests, passedTests, skippedTests };
}

function renderFailureBlock(entry: AgentFailureEntry, labelPrefix: string): string {
  const lines: string[] = [];
  lines.push(`### ${labelPrefix}${entry.index}. ${entry.title}`);
  lines.push('');
  lines.push(`- **Spec**: \`${entry.spec}\``);
  lines.push(`- **Suite**: ${entry.suite}`);
  if (entry.tags.length > 0) {
    lines.push(`- **Tags**: ${entry.tags.map((t) => `\`${t}\``).join(' ')}`);
  }
  lines.push(`- **Failure Category**: \`${entry.category}\``);
  lines.push(
    `- **Status**: \`${entry.status}\` | **Retries**: ${entry.retries} | **Duration**: ${formatDuration(entry.durationMs)}`
  );

  if (entry.failedSteps.length > 0) {
    lines.push('- **Failed Step(s)**:');
    for (const step of entry.failedSteps.slice(0, 5)) {
      const locSuffix = step.location ? ` (\`${step.location}\`)` : '';
      lines.push(`  - \`${step.title}\`${locSuffix}`);
    }
  }

  lines.push('');
  lines.push('**Reason for Failure:**');
  lines.push('```text');
  lines.push(entry.reason);
  lines.push('```');

  if (entry.stackTrace.length > 0) {
    lines.push('**Relevant Stack Trace:**');
    lines.push('```text');
    lines.push(entry.stackTrace.join('\n'));
    lines.push('```');
  }

  if (entry.attachments.length > 0) {
    lines.push('**Evidence / Attachments:**');
    for (const att of entry.attachments) {
      lines.push(`- ${att.name} (\`${att.contentType}\`): \`${att.path}\``);
    }
  }

  lines.push('');
  return lines.join('\n');
}

function buildAgentMarkdown(summary: AgentReportSummary): string {
  const statusIcon = summary.overallStatus === 'PASSED' ? '✅ PASSED' : '❌ FAILED';
  const lines: string[] = [];

  lines.push(`# ${summary.reportName}`);
  lines.push('');
  lines.push(`**Overall Result**: ${statusIcon} | **Pass Rate**: ${summary.counts.passRatePercent}% | **Duration**: ${summary.durationFormatted}`);
  lines.push('');
  lines.push('| Field | Value |');
  lines.push('| :--- | :--- |');
  lines.push(`| **Run Source** | ${summary.runSource} |`);
  lines.push(`| **Environment** | ${summary.environment} |`);
  lines.push(`| **Git Branch** | \`${summary.branch}\` |`);
  lines.push(`| **Timestamp** | ${summary.generatedAt} |`);
  if (summary.buildUrl) {
    lines.push(`| **Jenkins Build** | ${summary.buildUrl} |`);
  }
  lines.push(`| **Interactive Report** | \`${summary.reportFiles.html}\` (run \`npm run report\` locally) |`);
  lines.push('');

  lines.push('## Execution Summary');
  lines.push('');
  lines.push('| Total | Passed | Failed | Flaky | Skipped | Pass Rate |');
  lines.push('| :---: | :---: | :---: | :---: | :---: | :---: |');
  lines.push(
    `| **${summary.counts.total}** | ${summary.counts.passed} | ${summary.counts.failed} | ${summary.counts.flaky} | ${summary.counts.skipped} | **${summary.counts.passRatePercent}%** |`
  );
  lines.push('');

  if (summary.failures.length > 0) {
    lines.push(`## Failures (${summary.failures.length})`);
    lines.push('');
    for (const failure of summary.failures) {
      lines.push(renderFailureBlock(failure, ''));
    }
  } else {
    lines.push('## Failures (0)');
    lines.push('');
    lines.push(`✅ All ${summary.counts.passed} executed test(s) passed with no failures.`);
    lines.push('');
  }

  if (summary.flakyTests.length > 0) {
    lines.push(`## Flaky Tests (${summary.flakyTests.length} — Passed on Retry)`);
    lines.push('');
    for (const flaky of summary.flakyTests) {
      lines.push(renderFailureBlock(flaky, 'Flaky #'));
    }
  }

  if (summary.passedTests.length > 0) {
    lines.push(`## Passed Tests (${summary.passedTests.length})`);
    lines.push('');
    lines.push('| Spec | Test Title | Duration |');
    lines.push('| :--- | :--- | :---: |');
    for (const test of summary.passedTests) {
      const specFile = test.spec.split(':')[0];
      const safeTitle = test.title.replace(/\|/g, '\\|');
      lines.push(`| \`${specFile}\` | ${safeTitle} | ${formatDuration(test.durationMs)} |`);
    }
    lines.push('');
  }

  if (summary.skippedTests.length > 0) {
    lines.push(`## Skipped Tests (${summary.skippedTests.length})`);
    lines.push('');
    for (const test of summary.skippedTests) {
      lines.push(`- \`${test.spec}\` — ${test.title}`);
    }
    lines.push('');
  }

  if (summary.failures.length > 0 || summary.flakyTests.length > 0) {
    lines.push('## Agent Analysis & Triage Guide');
    lines.push('');
    lines.push(
      'When sharing this report with an AI agent to debug, fix, or file a bug report:'
    );
    lines.push('1. Inspect each failed test **Spec (`file:line`)**, **Failure Category**, and **Reason for Failure** above.');
    lines.push('2. Review linked **Evidence / Attachments** (screenshot, video, trace) under `reports/artifacts/`.');
    lines.push('3. Determine whether the root cause is a **Test/Locator/Timing issue** (fix in Page Object / Spec) or a **Real Application Bug** (reproduce against staging and file a bug report with evidence — never weaken assertions).');
    lines.push('');
  }

  return lines.join('\n');
}

function getReportTitle(): string {
  const buildNum = process.env.BUILD_NUMBER;
  if (buildNum) {
    return `CTMQ Playwright Report — Jenkins Build #${buildNum}`;
  }
  return 'CTMQ Playwright Report (Local)';
}

function getRunSource(): string {
  const buildNum = process.env.BUILD_NUMBER;
  const jobName = process.env.JOB_NAME;
  if (buildNum) {
    return jobName ? `Jenkins (${jobName} #${buildNum})` : `Jenkins Build #${buildNum}`;
  }
  return 'Local Run';
}

function getGitBranch(): string {
  if (process.env.GIT_BRANCH) return process.env.GIT_BRANCH;
  if (process.env.BRANCH_NAME) return process.env.BRANCH_NAME;

  try {
    const headPath = path.resolve(process.cwd(), '.git/HEAD');
    if (fs.existsSync(headPath)) {
      const content = fs.readFileSync(headPath, 'utf-8').trim();
      const prefix = 'ref: refs/heads/';
      if (content.startsWith(prefix)) {
        return content.slice(prefix.length);
      }
      return content.slice(0, 10);
    }
  } catch {
    // Fallback cleanly if .git is unavailable
  }

  return 'local';
}

export function createMonocartOptions(stagingOrigin: string): MonocartReporterOptions {
  return {
    name: getReportTitle(),
    outputFile: `./${REPORT_HTML_FILE}`,
    json: true,
    clean: true,
    copyAttachments: false,
    tags: {
      smoke: { background: '#16a34a', color: '#ffffff' },
      regression: { background: '#2563eb', color: '#ffffff' },
      api: { background: '#7c3aed', color: '#ffffff' },
      '/^CTMQ-/': { background: '#d97706', color: '#ffffff' },
    },
    onEnd: async (reportData: any, _helper: Helper) => {
      const { failures, flakyTests, passedTests, skippedTests } = collectCases(
        reportData?.rows as MonocartRow[] | undefined
      );

      const total =
        failures.length + flakyTests.length + passedTests.length + skippedTests.length;
      const effectivePassed = passedTests.length + flakyTests.length;
      const executed = total - skippedTests.length;
      const passRatePercent =
        executed > 0 ? Math.round((effectivePassed / executed) * 1000) / 10 : 0;

      const durationMs = Number(reportData?.duration || 0);
      const summary: AgentReportSummary = {
        reportName: reportData?.name || getReportTitle(),
        overallStatus: failures.length === 0 ? 'PASSED' : 'FAILED',
        generatedAt: new Date().toISOString(),
        environment: stagingOrigin,
        runSource: getRunSource(),
        branch: getGitBranch(),
        buildUrl: process.env.BUILD_URL || undefined,
        durationMs,
        durationFormatted: formatDuration(durationMs),
        counts: {
          total,
          passed: passedTests.length,
          failed: failures.length,
          flaky: flakyTests.length,
          skipped: skippedTests.length,
          passRatePercent,
        },
        reportFiles: {
          html: REPORT_HTML_FILE,
          json: `${REPORT_DIR}/index.json`,
          summaryMd: REPORT_SUMMARY_MD,
          summaryJson: REPORT_SUMMARY_JSON,
          junit: REPORT_JUNIT_FILE,
        },
        failures,
        flakyTests,
        passedTests,
        skippedTests,
      };

      fs.mkdirSync(REPORT_DIR, { recursive: true });
      fs.writeFileSync(REPORT_SUMMARY_MD, buildAgentMarkdown(summary), 'utf-8');
      fs.writeFileSync(REPORT_SUMMARY_JSON, JSON.stringify(summary, null, 2), 'utf-8');

      console.log('');
      console.log('==============================================================');
      console.log(`📊 Report Summary : ${summary.overallStatus} (${passedTests.length} passed, ${failures.length} failed, ${flakyTests.length} flaky, ${skippedTests.length} skipped)`);
      console.log(`🌐 Monocart HTML  : ${REPORT_HTML_FILE}  (open via: npm run report)`);
      console.log(`🤖 Agent Summary  : ${REPORT_SUMMARY_MD}`);
      console.log(`📄 Machine JSON   : ${REPORT_SUMMARY_JSON}`);
      console.log('==============================================================');
    },
  };
}
