/**
 * Phase 7.1 — Retrieval Evaluation Suite with Lexical Grounding Guard
 *
 * Evaluates Role-Scoped Hybrid RAG (`rag-query.js`) offline (`queryTimeNetworkCall: false`)
 * against the golden query benchmark (`scripts/context-engine/eval/golden-set.json`) across:
 *   - `--scope planning` (Jira Tickets, Test Plans, Manual Reports, Domain Docs)
 *   - `--scope automation` (Code AST, Gotchas, Explorations, Knowledge Graph)
 *   - Out-of-domain `ABSTAIN` trap queries
 *
 * Metrics computed:
 *   - Recall@8 (fraction of expected targets surfaced in top 8)
 *   - nDCG@8 (graded relevance: primary=2, secondary=1)
 *   - MRR (Mean Reciprocal Rank of first primary hit)
 *   - Abstention Precision, Recall, F1, False Abstain Rate, OOD Leak Rate
 *   - Lexical Grounding Guard Metric (mean lexicalCoverage on grounded hits,
 *     zero planning->code scope leaks, zero OOD leaks, queryTimeNetworkCall === false)
 *
 * Usage:
 *   npm run rag:eval
 *   node scripts/context-engine/eval-retrieval.js [--scope planning|automation|all] [--no-rerank] [--json]
 */

const fs = require('fs');
const path = require('path');
const { runHybridRagQuery } = require('./rag-query');

const REPO_ROOT = path.resolve(__dirname, '../../');
const DEFAULT_GOLDEN_PATH = path.join(__dirname, 'eval', 'golden-set.json');
const REPORT_OUTPUT_PATH = path.join(REPO_ROOT, '.context', 'rag-eval-report.json');

function loadGoldenSet(goldenPath = DEFAULT_GOLDEN_PATH) {
  return JSON.parse(fs.readFileSync(goldenPath, 'utf-8'));
}

function matchesTarget(chunk, target) {
  if (!chunk || !target) return false;
  if (target.file && chunk.file !== target.file) return false;
  if (target.fileContains && !(chunk.file || '').includes(target.fileContains)) return false;
  if (target.ticketKey && (chunk.ticketKey || '').toUpperCase() !== target.ticketKey.toUpperCase()) return false;
  if (target.kind && chunk.kind !== target.kind) return false;
  if (target.name && chunk.name !== target.name) return false;
  if (target.nameContains && !(chunk.name || '').toLowerCase().includes(target.nameContains.toLowerCase())) {
    return false;
  }
  return true;
}

/**
 * Computes graded relevance (2 = primary target, 1 = secondary target, 0 = irrelevant)
 * for a single retrieved result against a golden query specification.
 */
function gradeResult(result, goldenQuery) {
  const chunk = result.chunk;
  for (const t of goldenQuery.primaryTargets || []) {
    if (matchesTarget(chunk, t)) return 2;
  }
  for (const t of goldenQuery.secondaryTargets || []) {
    if (matchesTarget(chunk, t)) return 1;
  }
  return 0;
}

function computeDcg(grades, k = 8) {
  let dcg = 0;
  const n = Math.min(grades.length, k);
  for (let i = 0; i < n; i++) {
    const rel = grades[i];
    if (rel > 0) {
      dcg += (Math.pow(2, rel) - 1) / Math.log2(i + 2);
    }
  }
  return dcg;
}

function computeNdcgAtK(results, goldenQuery, k = 8) {
  const topK = results.slice(0, k);
  const actualGrades = topK.map(r => gradeResult(r, goldenQuery));
  const dcg = computeDcg(actualGrades, k);

  const idealGrades = [
    ...(goldenQuery.primaryTargets || []).map(() => 2),
    ...(goldenQuery.secondaryTargets || []).map(() => 1)
  ].slice(0, k);

  const idcg = computeDcg(idealGrades, k);
  if (idcg === 0) return 1.0;
  return Math.min(1.0, dcg / idcg);
}

/**
 * Target-level Recall@K: what fraction of distinct expected targets (primary + secondary)
 * were matched by at least one chunk in top-K?
 */
function computeRecallAtK(results, goldenQuery, k = 8) {
  const allTargets = [
    ...(goldenQuery.primaryTargets || []),
    ...(goldenQuery.secondaryTargets || [])
  ];
  if (allTargets.length === 0) return 1.0;

  const topK = results.slice(0, k);
  let matchedTargets = 0;
  for (const target of allTargets) {
    if (topK.some(r => matchesTarget(r.chunk, target))) {
      matchedTargets++;
    }
  }
  return matchedTargets / allTargets.length;
}

function computeMrr(results, goldenQuery, k = 8) {
  const topK = results.slice(0, k);
  for (let i = 0; i < topK.length; i++) {
    const g = gradeResult(topK[i], goldenQuery);
    if (g >= 2) return 1 / (i + 1);
  }
  // Fall back to secondary hit at half credit if no primary hit ranked
  for (let i = 0; i < topK.length; i++) {
    const g = gradeResult(topK[i], goldenQuery);
    if (g >= 1) return 0.5 / (i + 1);
  }
  return 0;
}

function countPlanningCodeLeaks(scope, results) {
  if (scope !== 'planning') return 0;
  return results.filter(
    r =>
      r.chunk.corpus === 'code' ||
      r.chunk.kind === 'gotcha' ||
      /^(pages|tests|fixtures|test-data|utils)\//.test(r.chunk.file || '')
  ).length;
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

/**
 * Evaluates a golden query set against `runHybridRagQuery` with optional weight/threshold overrides.
 */
async function evaluateGoldenSet(options = {}) {
  const start = Date.now();
  const golden = options.golden || loadGoldenSet(options.goldenPath || DEFAULT_GOLDEN_PATH);
  const scopeFilter = options.scope || 'all';
  const k = options.k || 8;
  const limit = Math.max(k, options.limit || 10);

  const queries = golden.queries.filter(q => scopeFilter === 'all' || q.scope === scopeFilter);
  const perQuery = [];

  let tpAbstain = 0;
  let fpAbstain = 0;
  let fnAbstain = 0;
  let tnAbstain = 0;
  let totalPlanningCodeLeaks = 0;
  let networkViolations = 0;

  const providersSeen = { vector: new Set(), reranker: new Set() };

  for (const q of queries) {
    const packet = await runHybridRagQuery({
      scope: q.scope,
      ticket: q.ticket || null,
      query: q.query,
      limit,
      noRerank: Boolean(options.noRerank),
      tierWeights: options.tierWeights || null,
      abstainThresholds: options.abstainThresholds || null
    });

    if (packet.providers.queryTimeNetworkCall !== false) networkViolations++;
    providersSeen.vector.add(packet.providers.vector);
    providersSeen.reranker.add(packet.providers.reranker);

    const planningLeaks = countPlanningCodeLeaks(q.scope, packet.results);
    totalPlanningCodeLeaks += planningLeaks;

    if (q.expectAbstain) {
      if (packet.abstain) tpAbstain++;
      else fnAbstain++;
    } else {
      if (packet.abstain) fpAbstain++;
      else tnAbstain++;
    }

    const recallAtK = q.expectAbstain ? null : computeRecallAtK(packet.results, q, k);
    const ndcgAtK = q.expectAbstain ? null : computeNdcgAtK(packet.results, q, k);
    const mrr = q.expectAbstain ? null : computeMrr(packet.results, q, k);

    perQuery.push({
      id: q.id,
      scope: q.scope,
      category: q.category,
      query: q.query,
      expectAbstain: Boolean(q.expectAbstain),
      actualAbstain: Boolean(packet.abstain),
      abstainReason: packet.abstainReason,
      recallAt8: recallAtK === null ? null : round4(recallAtK),
      ndcgAt8: ndcgAtK === null ? null : round4(ndcgAtK),
      mrr: mrr === null ? null : round4(mrr),
      lexicalCoverage: packet.grounding.lexicalCoverage,
      topBm25Score: packet.grounding.topBm25Score,
      topVectorSim: packet.grounding.topVectorSim,
      topRerankProb: packet.grounding.topRerankProb,
      planningCodeLeaks: planningLeaks,
      topHits: packet.results.slice(0, 3).map(r => `${r.chunk.kind}:${r.chunk.name || r.chunk.id} (${r.chunk.file})`),
      elapsedMs: packet.elapsedMs
    });
  }

  function summarizeBucket(items) {
    const inDomain = items.filter(i => !i.expectAbstain);
    const grounded = inDomain.filter(i => !i.actualAbstain);
    const avg = arr => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0);
    return {
      count: inDomain.length,
      groundedCount: grounded.length,
      recallAt8: round4(avg(inDomain.map(i => i.recallAt8 || 0))),
      ndcgAt8: round4(avg(inDomain.map(i => i.ndcgAt8 || 0))),
      mrr: round4(avg(inDomain.map(i => i.mrr || 0))),
      meanLexicalGrounding: round4(avg(grounded.map(i => i.lexicalCoverage || 0)))
    };
  }

  const overall = summarizeBucket(perQuery);
  const byScope = {
    planning: summarizeBucket(perQuery.filter(i => i.scope === 'planning')),
    automation: summarizeBucket(perQuery.filter(i => i.scope === 'automation'))
  };

  const totalInDomain = tpAbstain + fnAbstain > 0 ? fpAbstain + tnAbstain : perQuery.filter(i => !i.expectAbstain).length;
  const totalOod = tpAbstain + fnAbstain;

  const abstentionPrecision = tpAbstain + fpAbstain > 0 ? tpAbstain / (tpAbstain + fpAbstain) : 1.0;
  const abstentionRecall = totalOod > 0 ? tpAbstain / totalOod : 1.0;
  const abstentionF1 =
    abstentionPrecision + abstentionRecall > 0
      ? (2 * abstentionPrecision * abstentionRecall) / (abstentionPrecision + abstentionRecall)
      : 0;
  const falseAbstainRate = totalInDomain > 0 ? fpAbstain / totalInDomain : 0;
  const oodLeakRate = totalOod > 0 ? fnAbstain / totalOod : 0;

  const summary = {
    evaluatedAt: new Date().toISOString(),
    scopeFilter,
    totalQueries: perQuery.length,
    inDomainQueries: totalInDomain,
    oodTrapQueries: totalOod,
    providers: {
      vector: Array.from(providersSeen.vector),
      reranker: Array.from(providersSeen.reranker),
      queryTimeNetworkCall: networkViolations > 0
    },
    metrics: {
      recallAt8: overall.recallAt8,
      ndcgAt8: overall.ndcgAt8,
      mrr: overall.mrr,
      meanLexicalGrounding: overall.meanLexicalGrounding,
      abstentionPrecision: round4(abstentionPrecision),
      abstentionRecall: round4(abstentionRecall),
      abstentionF1: round4(abstentionF1),
      falseAbstainCount: fpAbstain,
      falseAbstainRate: round4(falseAbstainRate),
      oodLeakCount: fnAbstain,
      oodLeakRate: round4(oodLeakRate),
      planningCodeLeaks: totalPlanningCodeLeaks,
      networkViolations
    },
    byScope,
    elapsedMs: Date.now() - start
  };

  const guard = checkGroundingGuard(summary, golden.thresholds || {});
  return { summary, guard, perQuery, thresholds: golden.thresholds || {} };
}

/**
 * Lexical Grounding Guard + Quality Regression Gate.
 * Rejects any RAG configuration that weakens lexical grounding, leaks code into planning,
 * leaks OOD traps, or falls below recall/nDCG floors.
 */
function checkGroundingGuard(summary, thresholds = {}) {
  const m = summary.metrics;
  const checks = [
    {
      name: 'recall@8 floor',
      pass: m.recallAt8 >= (thresholds.minRecallAt8 ?? 0.75),
      actual: m.recallAt8,
      expected: `>= ${thresholds.minRecallAt8 ?? 0.75}`
    },
    {
      name: 'nDCG@8 floor',
      pass: m.ndcgAt8 >= (thresholds.minNdcgAt8 ?? 0.65),
      actual: m.ndcgAt8,
      expected: `>= ${thresholds.minNdcgAt8 ?? 0.65}`
    },
    {
      name: 'MRR floor',
      pass: m.mrr >= (thresholds.minMrr ?? 0.70),
      actual: m.mrr,
      expected: `>= ${thresholds.minMrr ?? 0.70}`
    },
    {
      name: 'Lexical Grounding Guard (anti-hallucination)',
      pass: m.meanLexicalGrounding >= (thresholds.minMeanLexicalGrounding ?? 0.45),
      actual: m.meanLexicalGrounding,
      expected: `>= ${thresholds.minMeanLexicalGrounding ?? 0.45}`
    },
    {
      name: 'ABSTAIN F1 floor',
      pass: m.abstentionF1 >= (thresholds.minAbstentionF1 ?? 0.90),
      actual: m.abstentionF1,
      expected: `>= ${thresholds.minAbstentionF1 ?? 0.90}`
    },
    {
      name: 'False abstain ceiling',
      pass: m.falseAbstainRate <= (thresholds.maxFalseAbstainRate ?? 0.05),
      actual: m.falseAbstainRate,
      expected: `<= ${thresholds.maxFalseAbstainRate ?? 0.05}`
    },
    {
      name: 'OOD trap leak ceiling',
      pass: m.oodLeakRate <= (thresholds.maxOodLeakRate ?? 0.0),
      actual: m.oodLeakRate,
      expected: `<= ${thresholds.maxOodLeakRate ?? 0.0}`
    },
    {
      name: 'Planning scope isolation (0 code/gotcha leaks)',
      pass: m.planningCodeLeaks <= (thresholds.maxPlanningCodeLeaks ?? 0),
      actual: m.planningCodeLeaks,
      expected: `<= ${thresholds.maxPlanningCodeLeaks ?? 0}`
    },
    {
      name: 'Zero query-time network calls',
      pass: m.networkViolations === 0,
      actual: m.networkViolations,
      expected: '=== 0'
    }
  ];

  const failures = checks.filter(c => !c.pass);
  return {
    passed: failures.length === 0,
    passedCount: checks.length - failures.length,
    totalChecks: checks.length,
    checks,
    failures
  };
}

function parseArgs(argv = process.argv.slice(2)) {
  const opts = { scope: 'all', noRerank: false, json: false, saveReport: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--scope' && argv[i + 1]) {
      opts.scope = argv[i + 1].toLowerCase();
      i++;
    } else if (argv[i] === '--no-rerank') {
      opts.noRerank = true;
    } else if (argv[i] === '--json') {
      opts.json = true;
    } else if (argv[i] === '--no-save') {
      opts.saveReport = false;
    }
  }
  return opts;
}

function persistEvalReport(report, scope = 'all') {
  fs.mkdirSync(path.dirname(REPORT_OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_OUTPUT_PATH, JSON.stringify(report, null, 2), 'utf-8');

  // Phase 8.3: Append compact trend record to .context/rag-eval-history.jsonl (merge=union safe)
  try {
    const historyPath = path.join(path.dirname(REPORT_OUTPUT_PATH), 'rag-eval-history.jsonl');
    const m = report.summary.metrics;
    const entry = {
      id: `eval_${report.summary.evaluatedAt.replace(/[^0-9]/g, '').slice(0, 14)}_${scope}`,
      evaluatedAt: report.summary.evaluatedAt,
      scope,
      recallAt8: m.recallAt8,
      ndcgAt8: m.ndcgAt8,
      mrr: m.mrr,
      meanLexicalGrounding: m.meanLexicalGrounding,
      abstentionF1: m.abstentionF1,
      falseAbstainCount: m.falseAbstainCount,
      oodLeakCount: m.oodLeakCount,
      planningCodeLeaks: m.planningCodeLeaks,
      guardPassed: report.guard.passed,
      passedChecks: report.guard.passedCount,
      totalChecks: report.guard.totalChecks,
      elapsedMs: report.summary.elapsedMs
    };
    fs.appendFileSync(historyPath, JSON.stringify(entry) + '\n', 'utf-8');
  } catch {
    // non-blocking history append
  }
}

async function main() {
  const opts = parseArgs();
  const report = await evaluateGoldenSet(opts);

  if (opts.saveReport) {
    persistEvalReport(report, opts.scope);
  }

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
    if (!report.guard.passed) process.exit(1);
    return;
  }

  const { summary, guard, perQuery } = report;
  const m = summary.metrics;

  console.log('\n🧪 Phase 7.1 — Hybrid RAG Retrieval Evaluation & Lexical Grounding Guard');
  console.log('='.repeat(84));
  console.log(
    `   Queries: ${summary.totalQueries} (${summary.inDomainQueries} in-domain, ${summary.oodTrapQueries} OOD traps) ` +
    `| Providers: ${summary.providers.vector.join('/')} + ${summary.providers.reranker.join('/')} ` +
    `| ${summary.elapsedMs}ms`
  );
  console.log('-'.repeat(84));
  console.log(`   Overall    | Recall@8: ${(m.recallAt8 * 100).toFixed(1)}% | nDCG@8: ${(m.ndcgAt8 * 100).toFixed(1)}% | MRR: ${(m.mrr * 100).toFixed(1)}% | LexGround: ${(m.meanLexicalGrounding * 100).toFixed(1)}%`);
  console.log(`   Planning   | Recall@8: ${(summary.byScope.planning.recallAt8 * 100).toFixed(1)}% | nDCG@8: ${(summary.byScope.planning.ndcgAt8 * 100).toFixed(1)}% | MRR: ${(summary.byScope.planning.mrr * 100).toFixed(1)}% | LexGround: ${(summary.byScope.planning.meanLexicalGrounding * 100).toFixed(1)}%`);
  console.log(`   Automation | Recall@8: ${(summary.byScope.automation.recallAt8 * 100).toFixed(1)}% | nDCG@8: ${(summary.byScope.automation.ndcgAt8 * 100).toFixed(1)}% | MRR: ${(summary.byScope.automation.mrr * 100).toFixed(1)}% | LexGround: ${(summary.byScope.automation.meanLexicalGrounding * 100).toFixed(1)}%`);
  console.log(`   ABSTAIN    | Precision: ${(m.abstentionPrecision * 100).toFixed(1)}% | Recall: ${(m.abstentionRecall * 100).toFixed(1)}% | F1: ${(m.abstentionF1 * 100).toFixed(1)}% | FalseAbstain: ${m.falseAbstainCount} | OODLeaks: ${m.oodLeakCount}`);
  console.log('-'.repeat(84));

  for (const c of guard.checks) {
    const icon = c.pass ? '✅' : '❌';
    console.log(`   ${icon} ${c.name.padEnd(46)} actual=${c.actual} (${c.expected})`);
  }

  // Show any weak queries for rapid diagnostics
  const weak = perQuery.filter(
    q => (!q.expectAbstain && (q.actualAbstain || q.recallAt8 < 0.5)) || (q.expectAbstain && !q.actualAbstain)
  );
  if (weak.length > 0) {
    console.log('\n⚠️  Diagnostic Attention Queries:');
    for (const w of weak) {
      console.log(
        `   • [${w.id}] (${w.scope}) abstain=${w.actualAbstain} (expected=${w.expectAbstain}) ` +
        `recall@8=${w.recallAt8} lex=${w.lexicalCoverage} vec=${w.topVectorSim} ce=${w.topRerankProb}`
      );
    }
  }

  console.log('='.repeat(84));
  console.log(
    `📊 RAG Eval Guard: ${guard.passed ? 'PASSED' : 'FAILED'} (${guard.passedCount}/${guard.totalChecks} checks) ` +
    `→ Saved ${path.relative(REPO_ROOT, REPORT_OUTPUT_PATH)}\n`
  );

  if (!guard.passed) process.exit(1);
}

if (require.main === module) {
  main().catch(err => {
    console.error('❌ RAG Eval crashed:', err);
    process.exit(1);
  });
}

module.exports = {
  loadGoldenSet,
  matchesTarget,
  gradeResult,
  computeRecallAtK,
  computeNdcgAtK,
  computeMrr,
  evaluateGoldenSet,
  checkGroundingGuard,
  persistEvalReport
};
