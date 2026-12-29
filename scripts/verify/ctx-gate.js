/**
 * Phase 7.3 — Unified Fail-Closed Quality & Context Gate (`npm run ctx:gate`)
 *
 * Orchestrates all 4 mechanical fail-closed validators in sequence (<2s offline):
 *   1. `secret-scan.js --strict`   — Zero unredacted secrets or live `.env` credentials
 *   2. `verify-anchors.js`         — All corpus/graph file+line anchors & doc links valid
 *   3. `lint-arch.js`              — GEMINI.md architecture & Rule 0 strictly read-only DB guard
 *   4. `context-health-check.js`   — `.context/` corpora, ONNX int8 vectors & graph fresh/aligned
 *   Optional (`--with-eval`):
 *   5. `eval-retrieval.js`         — 24-query Hybrid RAG evaluation + Lexical Grounding Guard
 *   Optional (`--with-evalops`):
 *   6. `eval-ops.js`               — Phase 16.2 Full AI EvalOps (Tier 1 Trajectory + Tier 2 Rubric/Mutation + Tier 3 Calibration)
 *
 * Exits non-zero immediately if ANY check fails (fail-closed for local & CI Jenkins Stage 2).
 *
 * Usage:
 *   npm run ctx:gate
 *   npm run ctx:gate -- --with-eval
 *   npm run ctx:gate -- --with-eval --with-evalops
 *   npm run ctx:gate -- --json
 */

const { runSecretScan } = require('./secret-scan');
const { runVerifyAnchors } = require('./verify-anchors');
const { runArchLint } = require('./lint-arch');
const { runContextHealthCheck } = require('./context-health-check');

async function runCtxGate(options = {}) {
  const start = Date.now();
  const checks = [
    runSecretScan({ strict: true }),
    runVerifyAnchors(),
    runArchLint(),
    runContextHealthCheck()
  ];

  if (options.withEval) {
    const { evaluateGoldenSet, persistEvalReport } = require('../context-engine/eval-retrieval');
    const evalOut = await evaluateGoldenSet();
    if (!options.noSave) {
      persistEvalReport(evalOut, 'all');
    }
    checks.push({
      validator: 'rag-eval-guard',
      passed: evalOut.guard.passed,
      passedCount: evalOut.guard.passedCount,
      totalChecks: evalOut.guard.totalChecks,
      metrics: evalOut.summary.metrics,
      failures: evalOut.guard.failures,
      elapsedMs: evalOut.summary.elapsedMs
    });
  }

  if (options.withEvalOps) {
    const { runEvalOps } = require('../evalops/eval-ops');
    const opsOut = await runEvalOps({ ticket: options.ticket });
    checks.push({
      validator: 'evalops-guard',
      passed: opsOut.passed,
      passedCount: opsOut.passedCount,
      totalChecks: opsOut.totalChecks,
      scorecard: opsOut.scorecard,
      failures: opsOut.failures,
      elapsedMs: opsOut.elapsedMs
    });
  }

  const passed = checks.every(c => c.passed);
  return {
    passed,
    passedValidators: checks.filter(c => c.passed).length,
    totalValidators: checks.length,
    checks,
    elapsedMs: Date.now() - start
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const json = argv.includes('--json');
  const withEval = argv.includes('--with-eval');
  const withEvalOps = argv.includes('--with-evalops');
  const tIdx = argv.indexOf('--ticket');
  const ticket = tIdx !== -1 ? argv[tIdx + 1] : null;

  const out = await runCtxGate({ withEval, withEvalOps, ticket });

  if (json) {
    console.log(JSON.stringify(out, null, 2));
    if (!out.passed) process.exit(1);
    return;
  }

  console.log('\n🚦 Phase 7.3 — Mechanical Fail-Closed Gate (`npm run ctx:gate`)');
  console.log('='.repeat(82));

  for (const c of out.checks) {
    const icon = c.passed ? '✅ PASS' : '❌ FAIL';
    let detail = '';
    if (c.validator === 'secret-scan') {
      detail = `${c.scannedFiles} files scanned, ${c.findingCount} findings`;
    } else if (c.validator === 'verify-anchors') {
      detail = `${c.checkedAnchors} anchors + ${c.checkedDocLinks} doc links, ${c.errorCount} broken`;
    } else if (c.validator === 'lint-arch') {
      detail = `${c.specsChecked} specs + ${c.pagesChecked} pages, ${c.errorCount} errors, ${c.warningCount} advisories`;
    } else if (c.validator === 'context-health-check') {
      detail = `${c.errorCount} errors, ${c.warningCount} warnings`;
    } else if (c.validator === 'rag-eval-guard') {
      detail = `${c.passedCount}/${c.totalChecks} checks (Recall@8=${(c.metrics.recallAt8 * 100).toFixed(1)}%, nDCG@8=${(c.metrics.ndcgAt8 * 100).toFixed(1)}%, ABSTAIN F1=${(c.metrics.abstentionF1 * 100).toFixed(1)}%)`;
    } else if (c.validator === 'evalops-guard') {
      const sc = c.scorecard || {};
      detail = `${c.passedCount}/${c.totalChecks} checks (Score=${sc.firstPassAndRework?.avgOverallScore ?? 'N/A'}/100, Rubric=${sc.acFaithfulness?.meanRubricScore ?? 'N/A'}/5, Mutation=${sc.mutationStrength?.meanKillRate !== undefined ? (sc.mutationStrength.meanKillRate * 100).toFixed(1) + '%' : 'N/A'})`;
    }
    console.log(`   ${icon}  ${c.validator.padEnd(22)} ${detail} (${c.elapsedMs}ms)`);

    if (!c.passed) {
      const list = c.findings || c.errors || c.failures || [];
      for (const item of list.slice(0, 10)) {
        const desc = item.message || item.issue || (item.rules ? `rules=[${item.rules.join(',')}]` : `${item.name}: actual=${item.actual} (${item.expected})`);
        const loc = item.file ? `${item.file}${item.line ? ':' + item.line : ''}` : item.source || '';
        console.error(`           ↳ ${loc ? loc + ' — ' : ''}${desc}`);
      }
    }
  }

  console.log('='.repeat(82));
  console.log(
    `🏁 ctx:gate Result: ${out.passed ? 'PASSED' : 'BLOCKED (FAIL-CLOSED)'} ` +
    `(${out.passedValidators}/${out.totalValidators} validators in ${out.elapsedMs}ms)\n`
  );

  if (!out.passed) process.exit(1);
}

if (require.main === module) {
  main().catch(err => {
    console.error('❌ ctx:gate crashed:', err);
    process.exit(1);
  });
}

module.exports = { runCtxGate };
