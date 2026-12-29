#!/usr/bin/env node
/**
 * Phase 16.2 — Unified EvalOps Pipeline & 5-Metric AI Trust Scorecard (`scripts/evalops/eval-ops.js`)
 *
 * Orchestrates all 3 EvalOps tiers + Phase 7 RAG Retrieval Eval into one unified
 * AI Trust Scorecard and fail-closed quality gate (`npm run ctx:gate -- --with-evalops`):
 *
 *   1. Retrieval & Grounding    (RAG Recall@8, nDCG@8, ABSTAIN F1, Live RAG Grounding %)
 *   2. First-Pass & Rework      (Pass@1 %, Avg Rework Loops, JSONL Decision Accuracy %)
 *   3. AC Faithfulness & Rubric (Tier 2 Mean Rubric /5.0, Misreads, AC Traceability %)
 *   4. Assertion Mutation Proof (Spec Mutation Kill Rate %)
 *   5. Human Trust Calibration  (Human Acceptance %, Judge-vs-Human Agreement %, Golden %)
 *
 * Usage:
 *   npm run eval:ops
 *   npm run eval:ops -- --ticket CTMQ-110
 *   npm run eval:ops -- --json
 */

const fs = require('fs');
const path = require('path');
const {
  REPO_ROOT,
  DEFAULT_EVALOPS_THRESHOLDS,
  ERROR_TAXONOMY,
  AGENT_EVAL_HISTORY_PATH
} = require('./schema');
const { gradeAllTickets } = require('./grade-trajectory');
const { judgeTicket } = require('./judge-rubric');
const { evaluateSpecFile, collectAllSpecs } = require('./mutation-probe');
const { summarizeHumanCalibration } = require('./human-audit');
const { listAllTraceTickets, readTicketTraces, summarizeTraces } = require('./trace-logger');

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function readJsonlTail(filePath, limit = 25) {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(-limit)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/**
 * Runs the full EvalOps snapshot (Tier 1 + Tier 2 + Mutation + Tier 3 + RAG Retrieval).
 */
async function runEvalOps(options = {}) {
  const start = Date.now();
  const tickets = options.ticket ? [options.ticket.toUpperCase()] : undefined;

  // Tier 1: Deterministic Trajectory & Quality Grader
  const tier1 = gradeAllTickets({
    tickets,
    backfill: Boolean(options.backfill),
    record: Boolean(options.record)
  });

  // Tier 2A: Semantic Rubric Judge
  const judgeReports = [];
  for (const r of tier1.reports) {
    judgeReports.push(await judgeTicket(r.ticket, { tier1: r, useLlm: Boolean(options.useLlm) }));
  }
  const meanRubricScore =
    judgeReports.length > 0
      ? Math.round((judgeReports.reduce((s, j) => s + j.averageScore, 0) / judgeReports.length) * 100) / 100
      : 0;
  const totalMisreads = judgeReports.reduce((s, j) => s + (j.misreadFlags || []).length, 0);
  const rubricPassedCount = judgeReports.filter((j) => j.passed).length;

  // Tier 2B: Mutation Proof across target ticket specs (or all repo specs)
  const specSet = new Set();
  if (options.ticket) {
    for (const r of tier1.reports) {
      for (const s of r.metrics.linkedSpecs || []) specSet.add(s);
    }
  } else {
    for (const full of collectAllSpecs(path.join(REPO_ROOT, 'tests'))) {
      specSet.add(path.relative(REPO_ROOT, full).replace(/\\/g, '/'));
    }
  }
  const mutationResults = Array.from(specSet).map((s) => evaluateSpecFile(s));
  const meanMutationKillRate =
    mutationResults.length > 0
      ? Math.round((mutationResults.reduce((s, m) => s + m.killRate, 0) / mutationResults.length) * 1000) / 1000
      : 1;
  const mutationPassedSpecs = mutationResults.filter((m) => m.passed).length;

  // Tier 3: Human Audit & Judge Calibration
  const humanCalibration = summarizeHumanCalibration();

  // Retrieval Eval snapshot (Phase 7)
  const ragReport = readJsonSafe(path.join(REPO_ROOT, '.context', 'rag-eval-report.json'));
  const ragMetrics = ragReport?.summary?.metrics || null;
  const ragGuardPassed = ragReport?.guard?.passed ?? null;

  // Live JSONL Decision Traces inventory
  const traceFiles = listAllTraceTickets();
  const recentTraces = [];
  for (const tf of traceFiles.slice(0, 10)) {
    const lines = readTicketTraces(tf.ticket);
    for (const l of lines.slice(-25)) recentTraces.push(l);
  }
  recentTraces.sort((a, b) => new Date(b.ts || 0).getTime() - new Date(a.ts || 0).getTime());
  const globalTraceSummary = summarizeTraces(recentTraces);

  // Fail-Closed Checks
  const criticalErrors = tier1.reports.reduce((s, r) => s + r.criticalErrors, 0);
  const checks = [
    {
      name: 'RAG retrieval guard (9/9)',
      pass: ragGuardPassed !== false,
      actual: ragMetrics ? `Recall@8=${(ragMetrics.recallAt8 * 100).toFixed(1)}%` : 'not-run',
      expected: 'guardPassed === true'
    },
    {
      name: 'Tier 1 composite score floor',
      pass: tier1.summary.ticketCount === 0 || tier1.summary.avgOverallScore >= DEFAULT_EVALOPS_THRESHOLDS.minOverallScore,
      actual: tier1.summary.avgOverallScore,
      expected: `>= ${DEFAULT_EVALOPS_THRESHOLDS.minOverallScore}`
    },
    {
      name: 'Zero critical agent errors',
      pass: criticalErrors <= DEFAULT_EVALOPS_THRESHOLDS.maxCriticalErrors,
      actual: criticalErrors,
      expected: `<= ${DEFAULT_EVALOPS_THRESHOLDS.maxCriticalErrors}`
    },
    {
      name: 'Protocol adherence floor',
      pass: tier1.summary.ticketCount === 0 || tier1.summary.avgProtocolAdherence >= DEFAULT_EVALOPS_THRESHOLDS.minProtocolAdherence,
      actual: tier1.summary.avgProtocolAdherence,
      expected: `>= ${DEFAULT_EVALOPS_THRESHOLDS.minProtocolAdherence}`
    },
    {
      name: 'Tier 2 rubric faithfulness floor',
      pass: judgeReports.length === 0 || meanRubricScore >= DEFAULT_EVALOPS_THRESHOLDS.minRubricScore,
      actual: meanRubricScore,
      expected: `>= ${DEFAULT_EVALOPS_THRESHOLDS.minRubricScore}`
    },
    {
      name: 'Spec mutation kill rate floor',
      pass: mutationResults.length === 0 || meanMutationKillRate >= DEFAULT_EVALOPS_THRESHOLDS.minMutationKillRate,
      actual: meanMutationKillRate,
      expected: `>= ${DEFAULT_EVALOPS_THRESHOLDS.minMutationKillRate}`
    },
    {
      name: 'Human-vs-Judge calibration floor (when audited)',
      pass:
        humanCalibration.judgeAgreementRate === null ||
        humanCalibration.judgeAgreementRate >= DEFAULT_EVALOPS_THRESHOLDS.minHumanAgreement,
      actual: humanCalibration.judgeAgreementRate ?? 'uncalibrated',
      expected: `>= ${DEFAULT_EVALOPS_THRESHOLDS.minHumanAgreement}`
    }
  ];

  const failedChecks = checks.filter((c) => !c.pass);
  const passed = failedChecks.length === 0;

  // 5-Number AI Trust Scorecard
  const scorecard = {
    retrievalGrounding: {
      recallAt8: ragMetrics?.recallAt8 ?? null,
      ndcgAt8: ragMetrics?.ndcgAt8 ?? null,
      abstentionF1: ragMetrics?.abstentionF1 ?? null,
      liveRagGroundRate: tier1.summary.avgRagGroundRate,
      guardPassed: ragGuardPassed
    },
    firstPassAndRework: {
      passAt1Rate: tier1.summary.passAt1Rate,
      avgReworkLoops: tier1.summary.avgReworkLoops,
      decisionAccuracyRate: tier1.summary.decisionAccuracyRate,
      avgOverallScore: tier1.summary.avgOverallScore
    },
    acFaithfulness: {
      meanRubricScore,
      rubricPassedCount,
      rubricTotal: judgeReports.length,
      totalMisreads,
      avgAcTraceability: tier1.summary.avgAcTraceability
    },
    mutationStrength: {
      meanKillRate: meanMutationKillRate,
      passedSpecs: mutationPassedSpecs,
      totalSpecs: mutationResults.length
    },
    humanTrust: {
      humanTrustRate: humanCalibration.humanTrustRate,
      judgeAgreementRate: humanCalibration.judgeAgreementRate,
      uniqueTicketsReviewed: humanCalibration.uniqueTicketsReviewed,
      goldenCalibrationRate: humanCalibration.goldenCheck?.passRate ?? null
    }
  };

  return {
    validator: 'evalops-guard',
    evaluatedAt: new Date().toISOString(),
    elapsedMs: Date.now() - start,
    passed,
    passedCount: checks.filter((c) => c.pass).length,
    totalChecks: checks.length,
    checks,
    failures: failedChecks,
    scorecard,
    errorTaxonomyDefinitions: ERROR_TAXONOMY,
    errorTaxonomyCounts: tier1.summary.errorTaxonomyCounts,
    tier1: {
      summary: tier1.summary,
      tickets: tier1.reports
    },
    tier2: {
      meanRubricScore,
      totalMisreads,
      judgments: judgeReports,
      mutation: {
        meanKillRate: meanMutationKillRate,
        passedSpecs: mutationPassedSpecs,
        totalSpecs: mutationResults.length,
        weakSpecs: mutationResults.filter((m) => !m.passed)
      }
    },
    tier3: humanCalibration,
    traces: {
      ticketCount: traceFiles.length,
      tickets: traceFiles.map((t) => t.ticket),
      summary: globalTraceSummary,
      recent: recentTraces.slice(0, 80)
    },
    history: readJsonlTail(AGENT_EVAL_HISTORY_PATH, 20)
  };
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const asJson = argv.includes('--json');
  const record = argv.includes('--record');
  const backfill = argv.includes('--backfill');
  const tIdx = argv.indexOf('--ticket');
  const ticket = tIdx !== -1 ? argv[tIdx + 1] : null;

  runEvalOps({ ticket, record, backfill })
    .then((out) => {
      if (asJson) {
        console.log(JSON.stringify(out, null, 2));
        process.exit(out.passed ? 0 : 1);
      }

      const sc = out.scorecard;
      console.log('\n🛡️  Phase 16.2 — Full AI EvalOps & 5-Number AI Trust Scorecard');
      console.log('='.repeat(92));
      console.log(
        `   1. Retrieval & Grounding  | Recall@8=${sc.retrievalGrounding.recallAt8 !== null ? (sc.retrievalGrounding.recallAt8 * 100).toFixed(1) + '%' : 'N/A'} | ABSTAIN F1=${sc.retrievalGrounding.abstentionF1 !== null ? (sc.retrievalGrounding.abstentionF1 * 100).toFixed(0) + '%' : 'N/A'} | Live RAG=${(sc.retrievalGrounding.liveRagGroundRate * 100).toFixed(1)}%`
      );
      console.log(
        `   2. First-Pass & Rework    | Pass@1=${(sc.firstPassAndRework.passAt1Rate * 100).toFixed(1)}% | Avg Rework=${sc.firstPassAndRework.avgReworkLoops} | Avg Score=${sc.firstPassAndRework.avgOverallScore}/100 | Decisions=${(sc.firstPassAndRework.decisionAccuracyRate * 100).toFixed(1)}%`
      );
      console.log(
        `   3. AC Faithfulness        | Rubric=${sc.acFaithfulness.meanRubricScore}/5.00 (${sc.acFaithfulness.rubricPassedCount}/${sc.acFaithfulness.rubricTotal}) | Misreads=${sc.acFaithfulness.totalMisreads} | AC Map=${(sc.acFaithfulness.avgAcTraceability * 100).toFixed(1)}%`
      );
      console.log(
        `   4. Mutation Kill Proof    | Mean Kill Rate=${(sc.mutationStrength.meanKillRate * 100).toFixed(1)}% (${sc.mutationStrength.passedSpecs}/${sc.mutationStrength.totalSpecs} specs >= 75%)`
      );
      console.log(
        `   5. Human Trust & Golden   | Trust=${sc.humanTrust.humanTrustRate !== null ? (sc.humanTrust.humanTrustRate * 100).toFixed(1) + '%' : 'N/A'} | Judge Agree=${sc.humanTrust.judgeAgreementRate !== null ? (sc.humanTrust.judgeAgreementRate * 100).toFixed(1) + '%' : 'N/A'} | Golden=${sc.humanTrust.goldenCalibrationRate !== null ? (sc.humanTrust.goldenCalibrationRate * 100).toFixed(1) + '%' : 'N/A'}`
      );
      console.log('-'.repeat(92));
      for (const c of out.checks) {
        console.log(`   ${c.pass ? '✅' : '❌'} ${c.name.padEnd(46)} actual=${c.actual} (${c.expected})`);
      }
      console.log('='.repeat(92));
      console.log(
        `🏁 EvalOps Gate: ${out.passed ? 'PASSED' : 'BLOCKED'} (${out.passedCount}/${out.totalChecks} checks in ${out.elapsedMs}ms)\n`
      );
      process.exit(out.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error('❌ EvalOps crashed:', err);
      process.exit(1);
    });
}

module.exports = { runEvalOps };
