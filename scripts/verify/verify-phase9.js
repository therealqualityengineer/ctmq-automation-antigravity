#!/usr/bin/env node
/**
 * Phase 9 End-to-End Verification Suite (`scripts/verify/verify-phase9.js`)
 *
 * Verifies all 4 Phase 9 execution scaling deliverables:
 *   9.1 Worker-Safe Auth `setup` Project & Immutable `.auth/` StorageState
 *   9.2 Playwright Sharding, Greedy LPT Duration Balancing & Blob Report Merger (`merge.config.ts`)
 *   9.3 Extended Tagging Matrix (`@critical` & `@module:<domain>`)
 *   9.4 Dockerized Playwright Runtime (`Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.env.example`)
 *   9.5 Mechanical Fail-Closed Gate (`ctx:gate`)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '../../');
const {
  TIMINGS_PATH,
  loadTimingsLedger,
  recordSpecDuration,
  planShards,
  collectSpecFiles
} = require('../sharding/shard-planner');
const { auditTags } = require('../sharding/tag-matrix');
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
  console.log('\n🧪 Phase 9 Verification Suite — Worker-Safe Auth, Sharding, Tags & Docker');
  console.log('='.repeat(78));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctmq-phase9-verify-'));

  try {
    // -------------------------------------------------------------------------
    // 9.1 Worker-Safe Auth Setup Project & Immutable .auth/
    // -------------------------------------------------------------------------
    await check('9.1 Worker-Safe Auth setup project & immutable .auth/ storageState', () => {
      assert.ok(fs.existsSync(path.join(REPO_ROOT, 'utils/authStorage.ts')), 'Missing utils/authStorage.ts');
      assert.ok(fs.existsSync(path.join(REPO_ROOT, 'tests/setup/auth.setup.ts')), 'Missing tests/setup/auth.setup.ts');

      const fixturesSrc = fs.readFileSync(path.join(REPO_ROOT, 'fixtures/customFixtures.ts'), 'utf8');
      assert.ok(!fixturesSrc.includes('.auth_cookies.json'), 'customFixtures.ts still references legacy mutable .auth_cookies.json');
      assert.ok(fixturesSrc.includes('readValidRoleStorageState'), 'customFixtures.ts must read immutable role storageState');

      const pwCfg = fs.readFileSync(path.join(REPO_ROOT, 'playwright.config.ts'), 'utf8');
      assert.ok(pwCfg.includes("name: 'setup'"), 'playwright.config.ts missing setup project');
      assert.ok(pwCfg.includes("dependencies: skipAuthSetup ? [] : ['setup']"), 'chromium project must depend on setup');
      assert.ok(pwCfg.includes("['blob'"), 'playwright.config.ts missing blob reporter mode');

      const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
      assert.ok(gitignore.includes('.auth/'), '.gitignore must ignore .auth/');
      assert.ok(gitignore.includes('/blob-report/'), '.gitignore must ignore /blob-report/');

      execSync(
        'npx tsc --noEmit --target es2022 --module commonjs --esModuleInterop --skipLibCheck utils/authStorage.ts utils/globalSetup.ts tests/setup/auth.setup.ts playwright.config.ts merge.config.ts',
        { cwd: REPO_ROOT, stdio: 'pipe' }
      );

      const listOut = execSync('npx playwright test --list --project=setup', {
        cwd: REPO_ROOT,
        stdio: 'pipe'
      }).toString('utf8');
      assert.ok(listOut.includes('setup/auth.setup.ts'), 'Playwright did not discover setup/auth.setup.ts');

      return 'setup project discovered, immutable .auth/ wired, 5 TS files typechecked';
    });

    // -------------------------------------------------------------------------
    // 9.2 Duration-Balanced Sharding, EWMA Timing Ledger & Blob Merge Config
    // -------------------------------------------------------------------------
    await check('9.2 Duration-Balanced LPT Shard Planner, EWMA ledger & merge.config.ts', () => {
      assert.ok(fs.existsSync(TIMINGS_PATH), 'Missing .context/test-timings.json');
      const allSpecs = collectSpecFiles();
      const ledger = loadTimingsLedger(TIMINGS_PATH);
      assert.strictEqual(
        Object.keys(ledger.specs).length,
        allSpecs.length,
        `Timing ledger has ${Object.keys(ledger.specs).length} specs, expected ${allSpecs.length}`
      );

      // Verify EWMA math in isolated temp ledger
      const tmpTimings = path.join(tmpDir, 'timings.json');
      const first = recordSpecDuration('tests/orders/ordersList.spec.ts', 10000, 5, { timingsPath: tmpTimings });
      assert.strictEqual(first.avgDurationMs, 10000);
      const second = recordSpecDuration('tests/orders/ordersList.spec.ts', 20000, 5, { timingsPath: tmpTimings });
      assert.strictEqual(second.avgDurationMs, 13000, 'EWMA (0.7*10000 + 0.3*20000) must equal 13000');

      // Verify 4-shard LPT partition covers 100% specs with 0 duplicates and tight balance
      const plan = planShards({ shardCount: 4 });
      const flattened = plan.shards.flatMap((s) => s.specs);
      assert.strictEqual(flattened.length, allSpecs.length, 'Shards must cover every spec');
      assert.strictEqual(new Set(flattened).size, allSpecs.length, 'Shards must not duplicate any spec');
      assert.ok(plan.balanceRatio <= 1.15, `Shard balance ratio ${plan.balanceRatio}x exceeds 1.15x`);

      // Verify tag & module filters
      const critPlan = planShards({ shardCount: 2, tag: '@critical' });
      assert.ok(critPlan.totalSpecs >= 9, `Expected >= 9 @critical specs, got ${critPlan.totalSpecs}`);
      const ordPlan = planShards({ shardCount: 2, module: 'orders' });
      assert.ok(ordPlan.totalSpecs >= 3, `Expected >= 3 orders specs, got ${ordPlan.totalSpecs}`);

      const mergeCfg = fs.readFileSync(path.join(REPO_ROOT, 'merge.config.ts'), 'utf8');
      assert.ok(mergeCfg.includes('monocart-reporter') && mergeCfg.includes("'junit'") && mergeCfg.includes("'html'"));

      return `${allSpecs.length} specs across 4 shards (balance ${plan.balanceRatio}x), EWMA & merge.config.ts verified`;
    });

    // -------------------------------------------------------------------------
    // 9.3 Extended Tagging Matrix (@critical & @module:<domain>)
    // -------------------------------------------------------------------------
    await check('9.3 Extended Tagging Matrix (@critical & @module:<domain>)', () => {
      const audit = auditTags();
      assert.strictEqual(audit.compliant, true, `Tag audit failed: missing=${JSON.stringify(audit.missingModuleTag)}`);
      assert.strictEqual(audit.moduleTaggedSpecs, audit.totalSpecs);
      assert.ok(audit.criticalSpecs >= 9, `Expected >= 9 @critical specs, got ${audit.criticalSpecs}`);
      return `${audit.moduleTaggedSpecs}/${audit.totalSpecs} @module:* tagged, ${audit.criticalSpecs} @critical, ${audit.smokeSpecs} @smoke`;
    });

    // -------------------------------------------------------------------------
    // 9.4 Dockerized Playwright Runtime & Secrets Contract
    // -------------------------------------------------------------------------
    await check('9.4 Dockerized Runtime (Dockerfile, .dockerignore, docker-compose.yml)', () => {
      const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');
      assert.ok(dockerfile.includes('mcr.microsoft.com/playwright:v1.49.0-noble'), 'Dockerfile base image mismatch');
      assert.ok(dockerfile.includes('npm ci'), 'Dockerfile must use deterministic npm ci');
      assert.ok(dockerfile.includes('USER pwuser'), 'Dockerfile must drop to non-root pwuser');

      const dockerignore = fs.readFileSync(path.join(REPO_ROOT, '.dockerignore'), 'utf8');
      assert.ok(dockerignore.includes('.env') && dockerignore.includes('.auth/') && dockerignore.includes('node_modules/'));

      const compose = fs.readFileSync(path.join(REPO_ROOT, 'docker-compose.yml'), 'utf8');
      for (const svc of ['auth-setup:', 'playwright:', 'shard-1:', 'shard-2:', 'report-merger:']) {
        assert.ok(compose.includes(svc), `docker-compose.yml missing service ${svc}`);
      }
      assert.ok(compose.includes('./.auth:/app/.auth:ro'), 'Shards must mount .auth read-only');

      const envEx = fs.readFileSync(path.join(REPO_ROOT, '.env.example'), 'utf8');
      assert.ok(envEx.includes('PW_BLOB_REPORT') && envEx.includes('SKIP_AUTH_SETUP'));

      return 'Dockerfile (v1.49.0-noble + pwuser), .dockerignore & 5-service docker-compose.yml verified';
    });

    // -------------------------------------------------------------------------
    // 9.5 Mechanical Fail-Closed Gate (ctx:gate)
    // -------------------------------------------------------------------------
    await check('9.5 Mechanical Fail-Closed Gate (`ctx:gate`)', async () => {
      const gate = await runCtxGate({ rootDir: REPO_ROOT, silent: true });
      const checks = gate.checks || [];
      const failed = checks.filter((c) => !c.passed);
      assert.strictEqual(gate.passed, true, `ctx:gate failed: ${JSON.stringify(failed)}`);
      return `${checks.filter((c) => c.passed).length}/${checks.length} gates passed in ${gate.elapsedMs}ms`;
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log('='.repeat(78));
  console.log(`📊 Phase 9 Verification: ${passedCount}/${results.length} checks PASSED\n`);
  process.exit(passedCount === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error('❌ Phase 9 verification crashed:', err);
  process.exit(1);
});
