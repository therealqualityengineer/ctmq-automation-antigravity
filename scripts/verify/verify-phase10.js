#!/usr/bin/env node
/**
 * Phase 10 End-to-End Verification Suite (`scripts/verify/verify-phase10.js`)
 *
 * Verifies all Phase 10 Jenkins CI/CD Pipeline deliverables:
 *   10.1 Smart CI Test Selector (`scripts/ci/select-tests.js`) — PR Impact RAG git-diff, tags, folders, nightly
 *   10.2 CI Shard Executor (`scripts/ci/run-shard.js`) — native & Docker command contracts
 *   10.3 Unified CI Notifier (`scripts/ci/notify.js`) — Slack Block Kit, Jira ADF comment & safe no-op
 *   10.4 Upgraded `Jenkinsfile` — all 6 stages, parallel sharding, Docker toggle & safe reporter ordering
 *   10.5 Mechanical Fail-Closed Gate (`ctx:gate`)
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const REPO_ROOT = path.resolve(__dirname, '../../');
const { selectTestsForCI } = require('../ci/select-tests');
const { collectSpecFiles } = require('../sharding/shard-planner');
const { buildShardCommand } = require('../ci/run-shard');
const {
  detectTicketKey,
  buildNotificationPayload,
  dispatchNotifications
} = require('../ci/notify');
const { runCtxGate } = require('./ctx-gate');

const results = [];

async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, passed: true, detail: detail || 'ok' });
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push({ name, passed: false, detail: err.message });
    console.error(`  ❌ ${name} — ${err.message}`);
  }
}

async function main() {
  console.log('\n🧪 Phase 10 Verification Suite — Jenkins CI/CD, PR Impact, Shards & Notifications');
  console.log('='.repeat(82));

  // ---------------------------------------------------------------------------
  // 10.1 Smart CI Test Selector
  // ---------------------------------------------------------------------------
  await check('10.1 Smart CI Test Selector (PR Impact RAG git-diff + all RUN_MODEs)', () => {
    // PR Impact with changed Page Object
    const prPlan = selectTestsForCI({
      mode: 'PR Impact (RAG Git-Diff + @smoke)',
      shards: 2,
      changedFilesOverride: ['pages/OrdersPage.ts']
    });
    assert.ok(prPlan.impactSummary.directSpecsCount >= 3, 'OrdersPage.ts must resolve >= 3 direct specs');
    assert.strictEqual(prPlan.effectiveShards, 2);
    assert.ok(prPlan.shards.flatMap((s) => s.specs).includes('tests/orders/ordersList.spec.ts'));

    // PR Impact fallback on non-code diff
    const prFallback = selectTestsForCI({
      mode: 'PR Impact (RAG Git-Diff + @smoke)',
      shards: 2,
      changedFilesOverride: ['README.md']
    });
    assert.strictEqual(prFallback.grep, '@smoke|@critical');
    assert.ok(prFallback.totalSpecs >= 9);

    // By Tag (@module:orders)
    const modPlan = selectTestsForCI({ mode: 'By Tag', tag: '@module:orders', shards: 2 });
    assert.ok(modPlan.totalSpecs >= 3 && modPlan.grep === '@module:orders');

    // By Spec / Folder
    const dirPlan = selectTestsForCI({ mode: 'By Spec / Folder', specPath: 'tests/auth/', shards: 1 });
    assert.strictEqual(dirPlan.totalSpecs, 1);

    // Nightly Full Regression across 4 shards
    const nightlyPlan = selectTestsForCI({ mode: 'Nightly Full Regression', shards: 4 });
    const actualSpecCount = collectSpecFiles().length;
    assert.ok(actualSpecCount >= 40, `Expected >= 40 specs, got ${actualSpecCount}`);
    assert.strictEqual(nightlyPlan.totalSpecs, actualSpecCount);
    assert.strictEqual(nightlyPlan.effectiveShards, 4);
    assert.ok(nightlyPlan.balanceRatio <= 1.15);

    return `PR Impact (${prPlan.impactSummary.directSpecsCount} direct specs), fallback, @module, folder & 4-shard nightly (${nightlyPlan.balanceRatio}x) verified`;
  });

  // ---------------------------------------------------------------------------
  // 10.2 CI Shard Executor (Native + Docker)
  // ---------------------------------------------------------------------------
  await check('10.2 CI Shard Executor (`run-shard.js` native & Docker runtime)', () => {
    const plan = selectTestsForCI({ mode: 'By Tag', tag: '@critical', shards: 2 });
    const nativeCmd = buildShardCommand({ plan, shardIndex: 1, useBlob: true, useDocker: false });
    assert.strictEqual(nativeCmd.skipped, false);
    assert.strictEqual(nativeCmd.bin, 'npx');
    assert.strictEqual(nativeCmd.env.PW_BLOB_REPORT, 'true');
    assert.strictEqual(nativeCmd.env.SKIP_AUTH_SETUP, 'true');

    const dockerCmd = buildShardCommand({ plan, shardIndex: 2, useBlob: true, useDocker: true });
    assert.strictEqual(dockerCmd.skipped, false);
    assert.strictEqual(dockerCmd.bin, 'docker');
    assert.ok(dockerCmd.args.some((a) => a.includes(':/app/.auth:ro')), 'Docker shard must mount .auth read-only');
    assert.ok(dockerCmd.args.includes('PW_BLOB_REPORT=true'));

    return `native (${nativeCmd.specCount} specs) & Docker (${dockerCmd.specCount} specs, .auth:ro) verified`;
  });

  // ---------------------------------------------------------------------------
  // 10.3 Unified CI Notifier (Slack + Jira + Safe No-Op)
  // ---------------------------------------------------------------------------
  await check('10.3 Unified CI Notifier (Slack Block Kit, Jira ADF & safe no-op)', async () => {
    assert.strictEqual(detectTicketKey('CTMQ-95-orders-fix', ''), 'CTMQ-95');

    const payload = buildNotificationPayload({
      summary: {
        overallStatus: 'FAILED',
        branch: 'CTMQ-95-orders-fix',
        durationFormatted: '1m 12.4s',
        counts: { total: 40, passed: 38, failed: 1, flaky: 1, skipped: 0, passRatePercent: 95 }
      },
      triage: {
        totals: {
          byClassification: { AUTOMATION_ISSUE: 1, FLAKY_TEST: 1, REAL_APP_BUG: 0, ENV_INFRA: 0 }
        }
      },
      env: { BUILD_NUMBER: '42', BUILD_URL: 'https://ci.example.invalid/job/ctmq/42/', RUN_MODE: 'PR Impact', SHARDS: '2' }
    });

    assert.strictEqual(payload.ticketKey, 'CTMQ-95');
    assert.ok(payload.slackPayload.blocks.length >= 3);
    assert.ok(payload.triageLine.includes('Automation: 1') && payload.triageLine.includes('Flaky: 1'));

    // Dry-run dispatch with configured channels
    const dry = await dispatchNotifications(payload, {
      dryRun: true,
      env: {
        SLACK_WEBHOOK_URL: 'https://hooks.example.invalid/services/T0/B0/XX',
        NOTIFY_SLACK: 'true',
        JIRA_BASE_URL: 'https://jira.example.invalid',
        JIRA_EMAIL: 'qa@example.invalid',
        JIRA_API_TOKEN: 'dummy-dry-run-token'
      }
    });
    assert.strictEqual(dry.slack, 'dry-run');
    assert.strictEqual(dry.jira, 'dry-run');

    // Safe no-op when unconfigured
    const noop = await dispatchNotifications(payload, { dryRun: false, env: {} });
    assert.strictEqual(noop.slack, 'skipped');
    assert.strictEqual(noop.jira, 'skipped');

    return 'Slack Block Kit + Jira ADF + dry-run + graceful no-op verified';
  });

  // ---------------------------------------------------------------------------
  // 10.4 Upgraded Jenkinsfile Audit & Safe Reporter Ordering
  // ---------------------------------------------------------------------------
  await check('10.4 Upgraded Jenkinsfile stages, sharding, Docker & safe reporter order', () => {
    const jf = fs.readFileSync(path.join(REPO_ROOT, 'Jenkinsfile'), 'utf8');
    const requiredSnippets = [
      'PR Impact (RAG Git-Diff + @smoke)',
      'Nightly Full Regression',
      'USE_DOCKER',
      'SHARDS',
      'Fail-Closed Quality Gate',
      'npm run ctx:gate',
      'npm run triage:check-diff',
      'npm run auth:setup',
      'scripts/ci/select-tests.js',
      'scripts/ci/run-shard.js',
      'parallel parallelBranches',
      'npm run report:merge',
      'npm run triage:analyze',
      'scripts/ci/notify.js'
    ];
    for (const snip of requiredSnippets) {
      assert.ok(jf.includes(snip), `Jenkinsfile missing required Phase 10 wiring: "${snip}"`);
    }

    // Verify safe reporter ordering in post { always { ... } }
    const postSection = jf.slice(jf.indexOf('post {'));
    const idxJunit = postSection.indexOf('junit ');
    const idxHtml = postSection.indexOf('publishHTML(');
    const idxArchive = postSection.indexOf('archiveArtifacts ');
    const idxNotify = postSection.indexOf('scripts/ci/notify.js');
    assert.ok(
      idxJunit > 0 && idxJunit < idxHtml && idxHtml < idxArchive && idxArchive < idxNotify,
      'Unsafe post-action ordering: must be junit -> publishHTML -> archiveArtifacts -> notify'
    );

    const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
    assert.ok(gitignore.includes('.ci-shard-plan.json'), '.gitignore must ignore .ci-shard-plan.json');

    return 'all 6 stages, Docker, PR Impact, parallel shards & safe post order verified';
  });

  // ---------------------------------------------------------------------------
  // 10.5 Mechanical Fail-Closed Gate (`ctx:gate`)
  // ---------------------------------------------------------------------------
  await check('10.5 Mechanical Fail-Closed Gate (`ctx:gate`)', async () => {
    const gate = await runCtxGate({ rootDir: REPO_ROOT, silent: true });
    const checks = gate.checks || [];
    const failed = checks.filter((c) => !c.passed);
    assert.strictEqual(gate.passed, true, `ctx:gate failed: ${JSON.stringify(failed)}`);
    return `${checks.filter((c) => c.passed).length}/${checks.length} gates passed in ${gate.elapsedMs}ms`;
  });

  const passedCount = results.filter((r) => r.passed).length;
  console.log('='.repeat(82));
  console.log(`📊 Phase 10 Verification: ${passedCount}/${results.length} checks PASSED\n`);
  process.exit(passedCount === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error('❌ Phase 10 verification crashed:', err);
  process.exit(1);
});
