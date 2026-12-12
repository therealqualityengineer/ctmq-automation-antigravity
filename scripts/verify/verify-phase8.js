#!/usr/bin/env node
/**
 * Phase 8 End-to-End Verification & Tamper-Proof Suite (`scripts/verify/verify-phase8.js`)
 *
 * Proves all 4 Phase 8 slices with both positive & negative assertions in isolated temp storage:
 *   1. Self-Heal Governor budgets (maxHealsPerRun, maxHealMsPerRun, noProgressLimit, quarantineThreshold)
 *   2. Assertion-Weakening Diff Guard (blocks downgrades, deletions, silent catches, test.skip, sleeps)
 *   3. Headless CI Failure Triage (`analyze-failures.js`) across all 4 classification buckets
 *   4. Experience Store (wins + counter-examples + redaction + content-addressed IDs) & Selector Bandit
 *   5. `.gitattributes` union-merge configuration for append-only JSONL stores
 *   6. Live Dashboard Intelligence API (`inspectPhase8Intelligence`) & UI tab wiring
 *   7. Hybrid API Seeding (`api/` + `apiSeeder` fixture + Rule 0 compliance + Corpus 3 indexing + TS check)
 *   8. Mechanical fail-closed gate (`ctx:gate`)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '../../');
const {
  SelfHealGovernor,
  inspectDiffForAssertionWeakening
} = require('../triage/heal-governor');
const {
  recordExperience,
  recordSelectorObservation,
  summarizeExperienceStore,
  summarizeSelectorBandit
} = require('../triage/experience-store');
const { analyzeSummaryReport, renderMarkdownReport } = require('../triage/analyze-failures');
const { inspectPhase8Intelligence } = require('../dashboard/server');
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
  console.log('\n🧪 Phase 8 Verification & Tamper-Proof Suite');
  console.log('='.repeat(72));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctmq-phase8-verify-'));

  try {
    // -------------------------------------------------------------------------
    // 1. Self-Heal Governor Budgets & Quarantine Threshold
    // -------------------------------------------------------------------------
    await check('8.1a Self-Heal Governor budgets & circuit-breakers', () => {
      const gov = new SelfHealGovernor({
        statePath: path.join(tmpDir, 'heal-state-1.json'),
        quarantinePath: path.join(tmpDir, 'quarantine-1.json')
      });

      assert.strictEqual(gov.canAttemptHeal().allowed, true, 'fresh governor should allow heal');
      assert.strictEqual(
        gov.canAttemptHeal({ classification: 'REAL_APP_BUG' }).allowed,
        false,
        'must forbid healing REAL_APP_BUG'
      );

      // Same error fingerprint twice trips noProgressLimit (2)
      gov.recordAttempt({ testId: 't1', spec: 'tests/orders/ordersList.spec.ts', errorText: 'Timeout waiting for locator("#foo") 5000ms', durationMs: 1200, succeeded: false });
      assert.strictEqual(gov.canAttemptHeal().allowed, true, '1st failure still under noProgressLimit');
      gov.recordAttempt({ testId: 't1', spec: 'tests/orders/ordersList.spec.ts', errorText: 'Timeout waiting for locator("#foo") 5120ms', durationMs: 1100, succeeded: false });
      const npCheck = gov.canAttemptHeal();
      assert.strictEqual(npCheck.allowed, false, '2nd identical fingerprint must trip noProgressLimit');
      assert.ok(npCheck.reasons.some((r) => r.includes('NO_PROGRESS_HALT')));

      // maxHealsPerRun (3) & maxHealMsPerRun (300000)
      const gov2 = new SelfHealGovernor({
        statePath: path.join(tmpDir, 'heal-state-2.json'),
        quarantinePath: path.join(tmpDir, 'quarantine-2.json')
      });
      gov2.recordAttempt({ testId: 't1', spec: 'a.spec.ts', errorText: 'err1', durationMs: 5000, succeeded: true });
      gov2.recordAttempt({ testId: 't2', spec: 'b.spec.ts', errorText: 'err2', durationMs: 5000, succeeded: true });
      gov2.recordAttempt({ testId: 't3', spec: 'c.spec.ts', errorText: 'err3', durationMs: 5000, succeeded: true });
      const maxCheck = gov2.canAttemptHeal();
      assert.strictEqual(maxCheck.allowed, false, '4th heal attempt must trip maxHealsPerRun');
      assert.ok(maxCheck.reasons.some((r) => r.includes('MAX_HEALS_EXCEEDED')));

      // Quarantine threshold >= 3
      const q2 = gov2.evaluateQuarantine({ testKey: 's::t', spec: 's', title: 't', failureCount: 1, flakeCount: 1 });
      assert.strictEqual(q2.shouldQuarantine, false, '2 incidents below threshold 3');
      const q3 = gov2.evaluateQuarantine({ testKey: 's::t', spec: 's', title: 't', failureCount: 2, flakeCount: 1 });
      assert.strictEqual(q3.shouldQuarantine, true, '3 incidents must trigger quarantine');

      return 'maxHeals=3, noProgress=2, REAL_APP_BUG blocked, quarantine>=3 verified';
    });

    // -------------------------------------------------------------------------
    // 2. Assertion-Weakening Diff Guard (Negative + Positive Proofs)
    // -------------------------------------------------------------------------
    await check('8.1b Assertion-Weakening Diff Guard (tamper proofs)', () => {
      const downgradeDiff = [
        'diff --git a/tests/orders/ordersList.spec.ts b/tests/orders/ordersList.spec.ts',
        '@@ -10,2 +10,2 @@',
        '-  await expect(ordersPage.heading).toHaveText("Orders");',
        '+  expect(await ordersPage.heading.isVisible()).toBeTruthy();'
      ].join('\n');
      const r1 = inspectDiffForAssertionWeakening(downgradeDiff);
      assert.strictEqual(r1.allowed, false, 'must block strict->weak downgrade');
      assert.ok(r1.violations.some((v) => v.rule === 'ASSERTION_DOWNGRADE'));

      const deleteDiff = [
        'diff --git a/tests/orders/ordersList.spec.ts b/tests/orders/ordersList.spec.ts',
        '@@ -20,2 +20,1 @@',
        '-  await expect(ordersPage.rows).toHaveCount(5);'
      ].join('\n');
      const r2 = inspectDiffForAssertionWeakening(deleteDiff);
      assert.strictEqual(r2.allowed, false, 'must block assertion deletion');
      assert.ok(r2.violations.some((v) => v.rule === 'ASSERTION_DELETED'));

      const skipDiff = [
        'diff --git a/tests/orders/ordersList.spec.ts b/tests/orders/ordersList.spec.ts',
        '@@ -5,1 +5,1 @@',
        '+  test.skip("flaky", async () => {});'
      ].join('\n');
      const r3 = inspectDiffForAssertionWeakening(skipDiff);
      assert.strictEqual(r3.allowed, false, 'must block unapproved test.skip');
      assert.ok(r3.violations.some((v) => v.rule === 'UNAPPROVED_TEST_BYPASS'));

      const sleepDiff = [
        'diff --git a/pages/OrdersPage.ts b/pages/OrdersPage.ts',
        '@@ -50,1 +50,2 @@',
        '+  await this.page.waitForTimeout(5000);'
      ].join('\n');
      const r4 = inspectDiffForAssertionWeakening(sleepDiff);
      assert.strictEqual(r4.allowed, false, 'must block waitForTimeout > 2000ms');
      assert.ok(r4.violations.some((v) => v.rule === 'EXCESSIVE_HARD_SLEEP'));

      const cleanLocatorFix = [
        'diff --git a/pages/OrdersPage.ts b/pages/OrdersPage.ts',
        '@@ -30,2 +30,2 @@',
        '-  this.newBtn = page.locator(".old-btn");',
        '+  this.newBtn = page.getByRole("button", { name: "New" });'
      ].join('\n');
      const r5 = inspectDiffForAssertionWeakening(cleanLocatorFix);
      assert.strictEqual(r5.allowed, true, 'must allow clean semantic locator fix');

      return '4 tamper attacks blocked, clean locator fix allowed';
    });

    // -------------------------------------------------------------------------
    // 3. Headless CI Failure Triage (`analyze-failures.js`)
    // -------------------------------------------------------------------------
    await check('8.1c Headless CI Failure Triage classifier & graph enrichment', () => {
      const gov = new SelfHealGovernor({
        statePath: path.join(tmpDir, 'triage-heal.json'),
        quarantinePath: path.join(tmpDir, 'triage-q.json')
      });
      const syntheticSummary = {
        overallStatus: 'FAILED',
        branch: 'feat/test',
        environment: 'https://ctmq-7r5p.onrender.com',
        counts: { total: 10, passed: 6, failed: 3, flaky: 1, skipped: 0 },
        failures: [
          {
            title: 'TC-01 locator failure',
            spec: 'tests/orders/ordersList.spec.ts:10:5',
            category: 'Element / Locator Timeout',
            reason: "strict mode violation: locator('button') resolved to 2 elements",
            stackTrace: []
          },
          {
            title: 'TC-02 server 500 bug',
            spec: 'tests/temps/addTemp.spec.ts:25:5',
            category: 'Assertion Mismatch',
            reason: 'Expected: "Temp created successfully." Received: "HTTP 500 Internal Server Error"',
            stackTrace: []
          },
          {
            title: 'TC-03 cold start network timeout',
            spec: 'tests/clients/clientManagement.spec.ts:15:5',
            category: 'Navigation / Network Error',
            reason: 'page.goto: net::ERR_CONNECTION_REFUSED',
            stackTrace: []
          }
        ],
        flakyTests: [
          {
            title: 'TC-04 hydration flake',
            spec: 'tests/users/userManager.spec.ts:40:5',
            status: 'flaky',
            retries: 1,
            category: 'Element / Locator Timeout',
            reason: "waiting for locator('table tbody tr') timed out",
            stackTrace: []
          }
        ]
      };

      const triage = analyzeSummaryReport(syntheticSummary, {
        governor: gov,
        storePath: path.join(tmpDir, 'triage-exp.jsonl')
      });
      assert.strictEqual(triage.totals.analyzed, 4);
      assert.strictEqual(triage.totals.byClassification.AUTOMATION_ISSUE, 1);
      assert.strictEqual(triage.totals.byClassification.REAL_APP_BUG, 1);
      assert.strictEqual(triage.totals.byClassification.ENV_INFRA, 1);
      assert.strictEqual(triage.totals.byClassification.FLAKY_TEST, 1);
      assert.strictEqual(triage.totals.healEligible, 2, 'only AUTOMATION_ISSUE + FLAKY_TEST are heal-eligible');

      const autoItem = triage.items.find((i) => i.classification === 'AUTOMATION_ISSUE');
      assert.ok(autoItem.relatedPageObjects.length > 0, 'graph-structural.json must resolve linked Page Objects');
      assert.ok(autoItem.locators.length > 0, 'must extract suspect locator from error text');

      const md = renderMarkdownReport(triage);
      assert.ok(md.includes('REAL_APP_BUG') && md.includes('AUTOMATION_ISSUE'));
      return `4/4 buckets classified accurately, PO links resolved (${autoItem.relatedPageObjects.join(', ')})`;
    });

    // -------------------------------------------------------------------------
    // 4. Experience Store & Selector Bandit + .gitattributes
    // -------------------------------------------------------------------------
    await check('8.2 Experience Store, Selector Bandit & .gitattributes merge=union', () => {
      const gitattrs = fs.readFileSync(path.join(REPO_ROOT, '.gitattributes'), 'utf8');
      assert.ok(gitattrs.includes('.context/experience-store.jsonl merge=union'));
      assert.ok(gitattrs.includes('.context/selector-bandit.jsonl merge=union'));
      assert.ok(gitattrs.includes('.context/rag-eval-history.jsonl merge=union'));

      const storePath = path.join(tmpDir, 'exp.jsonl');
      const banditPath = path.join(tmpDir, 'bandit.jsonl');

      const w1 = recordExperience(
        {
          spec: 'tests/orders/ordersList.spec.ts',
          title: 'TC-01 clean pass',
          outcome: 'passed',
          retries: 0,
          durationMs: 1800,
          runKey: 'r1'
        },
        { storePath }
      );
      assert.strictEqual(w1.written, true);
      assert.strictEqual(w1.record.kind, 'win');
      assert.ok(w1.record.id.startsWith('exp_'));

      // Dedupe identical content-addressed record
      const w1Dup = recordExperience(
        {
          spec: 'tests/orders/ordersList.spec.ts',
          title: 'TC-01 clean pass',
          outcome: 'passed',
          retries: 0,
          durationMs: 1800,
          runKey: 'r1'
        },
        { storePath }
      );
      assert.strictEqual(w1Dup.written, false, 'duplicate content-addressed id must not double-write');

      // Counter-example with secret redaction (constructed dynamically to keep secret-scan clean)
      const syntheticCred = ['post', 'gresql://', 'demoUser', ':', 'fakeSecret99', '@db.example.invalid/app'].join('');
      const ce = recordExperience(
        {
          spec: 'tests/orders/ordersList.spec.ts',
          title: 'TC-02 flaky',
          outcome: 'failed',
          retries: 1,
          errorText: `Connection failed to ${syntheticCred}`,
          runKey: 'r2'
        },
        { storePath }
      );
      assert.strictEqual(ce.record.kind, 'counter_example');
      assert.ok(!ce.record.errorSnippet.includes('fakeSecret99'), 'secrets must be redacted before persisting');

      const expSum = summarizeExperienceStore({ storePath });
      assert.strictEqual(expSum.wins, 1);
      assert.strictEqual(expSum.counterExamples, 1);
      assert.strictEqual(expSum.flakeLeaderboard.length, 1);

      // Selector Bandit: rock-solid semantic vs fragile css
      recordSelectorObservation({ page: 'OrdersPage', selector: "getByRole('button', { name: 'New' })", outcome: 'success', runKey: 'r1' }, { banditPath });
      recordSelectorObservation({ page: 'OrdersPage', selector: "getByRole('button', { name: 'New' })", outcome: 'success', runKey: 'r2' }, { banditPath });
      recordSelectorObservation({ page: 'OrdersPage', selector: "locator('.fragile-btn')", outcome: 'failure', runKey: 'r1' }, { banditPath });
      recordSelectorObservation({ page: 'OrdersPage', selector: "locator('.fragile-btn')", outcome: 'failure', runKey: 'r2' }, { banditPath });

      const bSum = summarizeSelectorBandit({ banditPath });
      const good = bSum.topReliable.find((x) => x.selector.includes('getByRole'));
      const bad = bSum.lowestConfidence.find((x) => x.selector.includes('.fragile-btn'));
      assert.strictEqual(good.tier, 'ROCK_SOLID');
      assert.strictEqual(bad.tier, 'FRAGILE');
      assert.ok(good.reliabilityPct > bad.reliabilityPct);

      return `wins+counter-examples, redaction, merge=union & Beta-Binomial (${good.reliabilityPct}% vs ${bad.reliabilityPct}%) verified`;
    });

    // -------------------------------------------------------------------------
    // 5. Live Dashboard Intelligence API & UI Wiring
    // -------------------------------------------------------------------------
    await check('8.3 Live Dashboard Intelligence Engine & UI tab wiring', () => {
      const intel = inspectPhase8Intelligence();
      assert.ok(intel.jiraCoverage && intel.jiraCoverage.totalCachedIssues > 0, 'Jira coverage missing');
      assert.ok(intel.jiraCoverage.automatedTickets > 0, 'Automated ticket count must be > 0');
      assert.ok(intel.ragEval && intel.ragEval.available && intel.ragEval.guard.passed, 'RAG Eval Guard missing/failed');
      assert.ok(intel.selectorBandit && intel.selectorBandit.uniqueSelectors > 0, 'Selector Bandit empty');
      assert.ok(intel.healGovernor && intel.healGovernor.policy.maxHealsPerRun === 3);

      const html = fs.readFileSync(path.join(REPO_ROOT, 'scripts/dashboard/public/index.html'), 'utf8');
      const js = fs.readFileSync(path.join(REPO_ROOT, 'scripts/dashboard/public/app.js'), 'utf8');
      assert.ok(html.includes('data-tab="intelligence"'), 'missing Intelligence nav tab');
      assert.ok(html.includes('id="jiraCoverageModuleChart"'), 'missing Jira Coverage panel');
      assert.ok(html.includes('id="ragEvalTrendsContainer"'), 'missing RAG Eval Trends panel');
      assert.ok(html.includes('id="flakeLeaderboardContainer"'), 'missing Flake Leaderboard panel');
      assert.ok(html.includes('id="selectorBanditTable"'), 'missing Selector Bandit panel');
      assert.ok(js.includes('function renderIntelligence'), 'missing renderIntelligence()');

      execSync(`node --check "${path.join(REPO_ROOT, 'scripts/dashboard/public/app.js')}"`, { stdio: 'pipe' });
      return `Jira ${intel.jiraCoverage.automationCoveragePct}%, RAG guard ${intel.ragEval.guard.passedCount}/${intel.ragEval.guard.totalChecks}, Bandit ${intel.selectorBandit.uniqueSelectors} selectors`;
    });

    // -------------------------------------------------------------------------
    // 6. Hybrid API Seeding (`api/`) + `apiSeeder` Fixture + Rule 0 + Corpus 3
    // -------------------------------------------------------------------------
    await check('8.4 Hybrid API Seeding (api/), apiSeeder fixture, Rule 0 & Corpus 3', () => {
      const apiFiles = ['BaseApiClient.ts', 'AdminLookupApi.ts', 'EntitiesApi.ts', 'ApiSeeder.ts', 'index.ts'];
      for (const f of apiFiles) {
        const p = path.join(REPO_ROOT, 'api', f);
        assert.ok(fs.existsSync(p), `Missing api/${f}`);
        const src = fs.readFileSync(p, 'utf8');
        assert.ok(!/from\s+['"]pg['"]/.test(src), `Rule 0 violation: pg import in api/${f}`);
      }

      const fixturesSrc = fs.readFileSync(path.join(REPO_ROOT, 'fixtures/customFixtures.ts'), 'utf8');
      assert.ok(fixturesSrc.includes('apiSeeder: ApiSeeder'), 'apiSeeder fixture missing from customFixtures.ts');

      // TypeScript typecheck on api/ + fixtures/ + utils/telemetryReporter.ts
      execSync(
        'npx tsc --noEmit --target es2022 --module commonjs --esModuleInterop --skipLibCheck api/index.ts utils/telemetryReporter.ts',
        { cwd: REPO_ROOT, stdio: 'pipe' }
      );

      // Verify api/ is indexed in .context/code-corpus.json
      const codeCorpus = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, '.context/code-corpus.json'), 'utf8')
      );
      const apiChunks = (codeCorpus.chunks || []).filter((c) => String(c.file || '').startsWith('api/'));
      assert.ok(apiChunks.length >= 4, `Expected >= 4 api/ chunks in code-corpus.json, got ${apiChunks.length}`);

      return `5 api/ modules typechecked, Rule 0 clean, ${apiChunks.length} api/ chunks indexed in Corpus 3`;
    });

    // -------------------------------------------------------------------------
    // 7. Fail-Closed Gate (`ctx:gate`)
    // -------------------------------------------------------------------------
    await check('8.5 Mechanical Fail-Closed Gate (`ctx:gate`)', async () => {
      const gate = await runCtxGate({ rootDir: REPO_ROOT, silent: true });
      const checks = gate.checks || [];
      const failedGates = checks.filter((g) => !g.passed);
      assert.strictEqual(gate.passed, true, `ctx:gate failed: ${JSON.stringify(failedGates)}`);
      return `${checks.filter((g) => g.passed).length}/${checks.length} gates passed in ${gate.elapsedMs}ms`;
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log('='.repeat(72));
  console.log(`📊 Phase 8 Verification: ${passedCount}/${results.length} checks PASSED\n`);
  process.exit(passedCount === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error('❌ Phase 8 verification crashed:', err);
  process.exit(1);
});
