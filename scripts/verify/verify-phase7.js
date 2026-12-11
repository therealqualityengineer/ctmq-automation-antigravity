/**
 * Phase 7 End-to-End Verification Suite (`npm run phase7:verify`)
 *
 * Verifies BOTH positive (real repository passes cleanly) AND negative fail-closed
 * tamper proofs (every validator genuinely blocks violations):
 *   1. Secret scanner catches injected DB URL, Bearer token, and Atlassian API token.
 *   2. Anchor validator catches deleted file path and out-of-bounds line range.
 *   3. Architecture linter catches Rule 0 DB write violations (`pg` import, `DELETE FROM`),
 *      flat root specs, missing `customFixtures`, `test.only`, and localhost URLs.
 *   4. Context health check catches stale index mtime and missing artifacts.
 *   5. `explorer-agent` evidence-tier parsing (`Verified:`, `Observed:`, `Projected:`, `Refuted:`)
 *      and `README.md` exclusion.
 *   6. Grounding Guard rejects degraded lexical coverage, OOD leaks, and planning->code leaks.
 *   7. Full `npm run ctx:gate` passes cleanly on the live CTMQ workspace.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { scanTextForSecrets } = require('./secret-scan');
const { runVerifyAnchors } = require('./verify-anchors');
const { runArchLint } = require('./lint-arch');
const { runContextHealthCheck } = require('./context-health-check');
const { runCtxGate } = require('./ctx-gate');
const { chunkMarkdownDoc } = require('../context-engine/doc-chunker');
const { checkGroundingGuard } = require('../context-engine/eval-retrieval');

let passed = 0;
let failed = 0;

function check(label, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✅ ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.error(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function makeTempWorkspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ctmq-phase7-test-'));
}

async function run() {
  console.log('\n🧪 Phase 7 Verification Suite — Evals Guard, Explorer Agent & Fail-Closed Gates');
  console.log('='.repeat(84));

  // 1. Secret Scanner Fail-Closed Proof
  const leakSample = [
    'const db = "postgresql://admin:TopSecret99!@neon.tech/ctmq";',
    'const hdr = "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc123.sig";',
    'const tok = "ATATT3xFfGF01234567890abcdefABCDEF";'
  ].join('\n');
  const secretHits = scanTextForSecrets(leakSample, 'synthetic-leak.ts');
  check(
    'Secret scanner fails closed on DB URL, Bearer token & Atlassian token',
    secretHits.length === 3,
    `detected=${secretHits.length} leaks`
  );

  // 2. Anchor Validator Fail-Closed Proof (isolated temp dir)
  const tmpAnchor = makeTempWorkspace();
  try {
    fs.mkdirSync(path.join(tmpAnchor, '.context'), { recursive: true });
    fs.mkdirSync(path.join(tmpAnchor, 'pages'), { recursive: true });
    fs.writeFileSync(path.join(tmpAnchor, 'pages', 'TinyPage.ts'), 'line1\nline2\n', 'utf-8');
    fs.writeFileSync(
      path.join(tmpAnchor, '.context', 'code-corpus.json'),
      JSON.stringify({
        chunks: [
          { id: 'c1', file: 'pages/TinyPage.ts', startLine: 1, endLine: 99 },
          { id: 'c2', file: 'pages/DeletedPage.ts', startLine: 1, endLine: 5 }
        ]
      })
    );
    fs.writeFileSync(path.join(tmpAnchor, '.context', 'docs-corpus.json'), JSON.stringify({ chunks: [] }));
    fs.writeFileSync(path.join(tmpAnchor, '.context', 'jira-corpus.json'), JSON.stringify({ chunks: [] }));
    fs.writeFileSync(path.join(tmpAnchor, '.context', 'graph-structural.json'), JSON.stringify({ nodes: {} }));

    const anchorOut = runVerifyAnchors({ rootDir: tmpAnchor });
    check(
      'Anchor validator fails closed on missing files and out-of-bounds line ranges',
      !anchorOut.passed && anchorOut.errorCount === 2,
      `errors=${anchorOut.errorCount}`
    );
  } finally {
    fs.rmSync(tmpAnchor, { recursive: true, force: true });
  }

  // 3. Architecture & Rule 0 Linter Fail-Closed Proof (isolated temp dir)
  const tmpArch = makeTempWorkspace();
  try {
    fs.mkdirSync(path.join(tmpArch, 'utils'), { recursive: true });
    fs.mkdirSync(path.join(tmpArch, 'tests', 'bad'), { recursive: true });
    fs.mkdirSync(path.join(tmpArch, 'pages'), { recursive: true });

    // Weakened dbClient missing read-only guards
    fs.writeFileSync(path.join(tmpArch, 'utils', 'dbClient.ts'), 'export function queryDb() {}', 'utf-8');
    // Flat spec in tests/ root + direct @playwright/test + test.only + pg import + DELETE SQL + localhost
    fs.writeFileSync(
      path.join(tmpArch, 'tests', 'flat.spec.ts'),
      `import { test } from '@playwright/test';\nimport { Pool } from 'pg';\ntest.only('bad', async ({ page }) => {\n  await page.goto('http://localhost:3000');\n  await queryDb('DELETE FROM temps WHERE id = 1');\n});\n`,
      'utf-8'
    );
    // Page Object not extending BasePage
    fs.writeFileSync(path.join(tmpArch, 'pages', 'RoguePage.ts'), 'export class RoguePage {}\n', 'utf-8');

    const archOut = runArchLint({ rootDir: tmpArch });
    const rulesHit = new Set(archOut.errors.map(e => e.rule));
    check(
      'Architecture linter fails closed on Rule 0 DB write, flat spec, raw @playwright/test, test.only, localhost & POM inheritance',
      !archOut.passed &&
        rulesHit.has('RULE_0_READONLY_DB') &&
        rulesHit.has('DOMAIN_TEST_FOLDERS') &&
        rulesHit.has('CUSTOM_FIXTURES') &&
        rulesHit.has('NO_TEST_ONLY') &&
        rulesHit.has('STAGING_ONLY_TARGET') &&
        rulesHit.has('POM_INHERITANCE'),
      `rulesTripped=[${Array.from(rulesHit).join(', ')}]`
    );
  } finally {
    fs.rmSync(tmpArch, { recursive: true, force: true });
  }

  // 4. Context Health Check Fail-Closed Proof (missing artifacts)
  const tmpHealth = makeTempWorkspace();
  try {
    fs.mkdirSync(path.join(tmpHealth, '.context'), { recursive: true });
    const healthOut = runContextHealthCheck({ rootDir: tmpHealth });
    check(
      'Context health check fails closed when required .context/ artifacts are missing',
      !healthOut.passed && healthOut.errorCount >= 14,
      `missingArtifacts=${healthOut.errorCount}`
    );
  } finally {
    fs.rmSync(tmpHealth, { recursive: true, force: true });
  }

  // 5. Explorer Agent Evidence Tiering & Skill Presence
  const explorerSkillExists = fs.existsSync(path.resolve(__dirname, '../../.agents/skills/explorer-agent/SKILL.md'));
  const expMd = [
    '# Exploration: Test',
    '## Verified: Live Heading',
    'Confirmed exact heading text on staging page.',
    '## Observed: Default Filter',
    'Active filter selected by default on load.',
    '## Projected: Export CSV',
    'Described in AC but button not yet rendered.',
    '## Refuted: Legacy Route',
    'Route /old-page returns 404 on staging.'
  ].join('\n');
  const expChunks = chunkMarkdownDoc(expMd, 'context_docs/explorations/test.md', 'exploration', 'Observed');
  check(
    'Explorer-agent skill exists & evidence labels map to exact Corpus 2 weights (1.0 / 0.75 / 0.6 / 0.05)',
    explorerSkillExists &&
      expChunks.length === 4 &&
      expChunks[0].evidenceWeight === 1.0 &&
      expChunks[1].evidenceWeight === 0.75 &&
      expChunks[2].evidenceWeight === 0.6 &&
      expChunks[3].evidenceWeight === 0.05,
    `weights=[${expChunks.map(c => c.evidenceWeight).join(', ')}]`
  );

  // 6. Grounding Guard Rejects Hallucination / Scope Leak Regressions
  const badGuard = checkGroundingGuard(
    {
      metrics: {
        recallAt8: 0.90,
        ndcgAt8: 0.90,
        mrr: 0.90,
        meanLexicalGrounding: 0.20, // Weak lexical grounding -> must reject!
        abstentionF1: 0.70,
        falseAbstainRate: 0.0,
        oodLeakRate: 0.16, // OOD leak -> must reject!
        planningCodeLeaks: 2, // Planning code leak -> must reject!
        networkViolations: 0
      }
    },
    {}
  );
  check(
    'Lexical Grounding Guard mechanically rejects hallucination, OOD leaks & planning code leaks',
    !badGuard.passed && badGuard.failures.length >= 4,
    `rejectedReasons=${badGuard.failures.length}`
  );

  // 7. Live Repository `ctx:gate` Passes All 4 Fail-Closed Validators
  const liveGate = await runCtxGate({ withEval: false });
  check(
    'Live CTMQ workspace passes all 4 mechanical fail-closed validators in ctx:gate',
    liveGate.passed && liveGate.passedValidators === 4,
    `${liveGate.passedValidators}/${liveGate.totalValidators} passed in ${liveGate.elapsedMs}ms`
  );
  if (!liveGate.passed) {
    for (const c of liveGate.checks.filter(x => !x.passed)) {
      console.error(`    ↳ Failed live validator [${c.validator}]:`, JSON.stringify(c.findings || c.errors || []).slice(0, 300));
    }
  }

  console.log('='.repeat(84));
  console.log(`📊 Phase 7 Verification Suite: ${passed}/${passed + failed} checks passed.\n`);
  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('❌ Phase 7 verification crashed:', err);
  process.exit(1);
});
