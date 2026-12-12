#!/usr/bin/env node
/**
 * Phase 10 — Unified CI Notifications (Slack Webhook + Jira REST Comment)
 * (`scripts/ci/notify.js`)
 *
 * Reads `reports/test-summary.json` and `reports/triage-report.json`, builds a concise
 * executive CI report, and dispatches to:
 *   - Slack Incoming Webhook (`SLACK_WEBHOOK_URL`) — rich Block Kit message
 *   - Jira Cloud Issue Comment (`JIRA_BASE_URL` + `JIRA_EMAIL` + `JIRA_API_TOKEN` + `JIRA_TICKET`)
 *
 * Safe Reporter Ordering:
 *   Runs AFTER JUnit, Monocart HTML, and Artifact archiving. Exits 0 cleanly if webhooks
 *   are unconfigured or unreachable (pass `--strict` to fail on dispatch errors).
 *
 * CLI usage:
 *   node scripts/ci/notify.js [--dry-run] [--json] [--strict]
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../');
const DEFAULT_SUMMARY_PATH = path.join(REPO_ROOT, 'reports', 'test-summary.json');
const DEFAULT_TRIAGE_PATH = path.join(REPO_ROOT, 'reports', 'triage-report.json');

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function detectTicketKey(branch, explicitTicket) {
  if (explicitTicket && /^[A-Z]+-\d+$/i.test(explicitTicket.trim())) {
    return explicitTicket.trim().toUpperCase();
  }
  const m = String(branch || '').match(/([A-Z]+-\d+)/i);
  return m ? m[1].toUpperCase() : null;
}

function buildNotificationPayload({ summary, triage, env = process.env }) {
  const status = summary?.overallStatus || (env.BUILD_STATUS || 'UNKNOWN').toUpperCase();
  const passed = status === 'PASSED';
  const counts = summary?.counts || { total: 0, passed: 0, failed: 0, flaky: 0, skipped: 0, passRatePercent: 0 };
  const branch = env.GIT_BRANCH || env.BRANCH_NAME || summary?.branch || 'main';
  const buildUrl = env.BUILD_URL || summary?.buildUrl || '';
  const buildNumber = env.BUILD_NUMBER || 'local';
  const runMode = env.RUN_MODE || 'CI Run';
  const shards = env.SHARDS || '1';
  const duration = summary?.durationFormatted || 'N/A';
  const ticketKey = detectTicketKey(branch, env.JIRA_TICKET);

  const triageCounts = triage?.totals?.byClassification || null;
  const triageLine = triageCounts
    ? `Automation: ${triageCounts.AUTOMATION_ISSUE} | Flaky: ${triageCounts.FLAKY_TEST} | App Bug: ${triageCounts.REAL_APP_BUG} | Env: ${triageCounts.ENV_INFRA}`
    : 'Zero failures triaged';

  const headerIcon = passed ? '✅' : '❌';
  const headline = `${headerIcon} CTMQ Playwright CI #${buildNumber} — ${status} (${counts.passed}/${counts.total} passed, ${counts.passRatePercent}%)`;

  const slackPayload = {
    text: headline,
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: headline.slice(0, 150) }
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Branch:*\n\`${branch}\`` },
          { type: 'mrkdwn', text: `*Mode / Shards:*\n${runMode} (${shards} shard${shards === '1' ? '' : 's'})` },
          { type: 'mrkdwn', text: `*Counts:*\nPass ${counts.passed} • Fail ${counts.failed} • Flaky ${counts.flaky} • Skip ${counts.skipped}` },
          { type: 'mrkdwn', text: `*Duration:*\n${duration}` }
        ]
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Headless CI Triage:* ${triageLine}${buildUrl ? `\n*Build & Reports:* <${buildUrl}|Jenkins Build #${buildNumber}>` : ''}`
        }
      }
    ]
  };

  const jiraCommentText = [
    headline,
    `Branch: ${branch} | Mode: ${runMode} | Shards: ${shards} | Duration: ${duration}`,
    `Results: Passed=${counts.passed}, Failed=${counts.failed}, Flaky=${counts.flaky}, Skipped=${counts.skipped} (${counts.passRatePercent}%)`,
    `CI Triage: ${triageLine}`,
    buildUrl ? `Build URL: ${buildUrl}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  return {
    status,
    headline,
    branch,
    ticketKey,
    counts,
    triageLine,
    slackPayload,
    jiraCommentText
  };
}

async function dispatchNotifications(payload, options = {}) {
  const env = options.env || process.env;
  const dryRun = Boolean(options.dryRun);
  const outcomes = { slack: 'skipped', jira: 'skipped', errors: [] };

  // 1. Slack Webhook
  const slackUrl = (env.SLACK_WEBHOOK_URL || '').trim();
  const slackEnabled = env.NOTIFY_SLACK !== 'false';
  if (slackUrl && slackEnabled) {
    if (dryRun) {
      outcomes.slack = 'dry-run';
    } else {
      try {
        const res = await fetch(slackUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload.slackPayload)
        });
        if (!res.ok) throw new Error(`Slack webhook HTTP ${res.status}`);
        outcomes.slack = 'sent';
      } catch (err) {
        outcomes.slack = 'failed';
        outcomes.errors.push(`Slack: ${err.message}`);
      }
    }
  }

  // 2. Jira REST Comment (if ticket & Jira API creds are configured)
  const jiraBase = (env.JIRA_BASE_URL || '').trim().replace(/\/+$/, '');
  const jiraEmail = (env.JIRA_EMAIL || '').trim();
  const jiraToken = (env.JIRA_API_TOKEN || '').trim();
  if (jiraBase && jiraEmail && jiraToken && payload.ticketKey) {
    if (dryRun) {
      outcomes.jira = 'dry-run';
    } else {
      try {
        const auth = Buffer.from(`${jiraEmail}:${jiraToken}`).toString('base64');
        const body = {
          body: {
            type: 'doc',
            version: 1,
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: payload.jiraCommentText }]
              }
            ]
          }
        };
        const res = await fetch(`${jiraBase}/rest/api/3/issue/${payload.ticketKey}/comment`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error(`Jira comment HTTP ${res.status}`);
        outcomes.jira = 'sent';
      } catch (err) {
        outcomes.jira = 'failed';
        outcomes.errors.push(`Jira: ${err.message}`);
      }
    }
  }

  return outcomes;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const asJson = args.includes('--json');
  const strict = args.includes('--strict');

  const summary = readJsonSafe(DEFAULT_SUMMARY_PATH);
  const triage = readJsonSafe(DEFAULT_TRIAGE_PATH);
  const payload = buildNotificationPayload({ summary, triage });
  const outcomes = await dispatchNotifications(payload, { dryRun });

  if (asJson) {
    console.log(JSON.stringify({ payload, outcomes }, null, 2));
  } else {
    console.log('\n📣 Phase 10 — Unified CI Notification Dispatch');
    console.log(`   Headline : ${payload.headline}`);
    console.log(`   Triage   : ${payload.triageLine}`);
    console.log(`   Channels : Slack=${outcomes.slack} | Jira=${outcomes.jira}${payload.ticketKey ? ` (${payload.ticketKey})` : ''}`);
    if (outcomes.errors.length > 0) {
      console.warn(`   Warnings : ${outcomes.errors.join('; ')}`);
    }
  }

  if (strict && outcomes.errors.length > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.warn(`⚠️  Notification script error (non-blocking): ${err.message}`);
    process.exit(0);
  });
}

module.exports = {
  detectTicketKey,
  buildNotificationPayload,
  dispatchNotifications
};
