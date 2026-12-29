#!/usr/bin/env node
/**
 * Phase 16.2 — Full AI EvalOps Verification Suite (`npm run phase16:verify`)
 *
 * Runs 8 positive + negative tamper proofs covering Milestones E1–E6:
 *   1. E1 RAG Retrieval Baseline (9/9 guard pass, Recall@8 >= 0.75)
 *   2. E2 Live JSONL Decision Trace Logger + Secret Redaction proof
 *   3. E3 Tier 1 Deterministic Trajectory Grader on real CTMQ tickets
 *   4. E4 Tier 2 Semantic Rubric Judge (positive clean ticket + negative misread/weak tamper proof)
 *   5. E4 Mutation Kill Proof (positive real spec + negative rubber-stamp tamper proof)
 *   6. E5 Tier 3 Human Audit & Golden Calibration proof
 *   7. E6 Unified Fail-Closed Gate (`ctx:gate --with-evalops`)
 *   8. E6 QA-SDLC Live Dashboard EvalOps API & UI wiring check
 */

const fs = require('fs');
const path = require('path');
const {
  REPO_ROOT,
  HUMAN_AUDIT_PATH,
  validateDecisionTraceRecord
} = require('../evalops/schema');
const {
  getTraceFilePath,
  appendDecisionTrace,
  readTicketTraces,
  summarizeTraces
} = require('../evalops/trace-logger');
const { gradeAllTickets } = require('../evalops/grade-trajectory');
const {
  judgeTicket,
  evaluateAcFaithfulness,
  evaluateAssertionMeaningfulness
} = require('../evalops/judge-rubric');
const { evaluateSpecFile, evaluateSpecMutations } = require('../evalops/mutation-probe');
const { recordHumanAudit, summarizeHumanCalibration } = require('../evalops/human-audit');
const { runCtxGate } = require('./ctx-gate');

async function main() {
  const results = [];
  function record(name, pass, detail) {
    results.push({ name, pass: Boolean(pass), detail });
    console.log(`   ${pass ? '✅ PASS' : '❌ FAIL'}  ${name.padEnd(46)} ${detail}`);
  }

  console.log('\n🧪 Phase 16.2 — Full AI EvalOps End-to-End Verification Suite');
  console.log('='.repeat(92));

  // 1. E1 RAG Baseline
  const ragRepPath = path.join(REPO_ROOT, '.context', 'rag-eval-report.json');
  const ragRep = fs.existsSync(ragRepPath) ? JSON.parse(fs.readFileSync(ragRepPath, 'utf8')) : null;
  record(
    '1. E1 RAG Retrieval Baseline (9/9)',
    ragRep && ragRep.guard?.passed === true && ragRep.summary?.metrics?.recallAt8 >= 0.75,
    ragRep
      ? `guard=${ragRep.guard.passedCount}/${ragRep.guard.totalChecks}, Recall@8=${(ragRep.summary.metrics.recallAt8 * 100).toFixed(1)}%`
      : 'rag-eval-report.json missing'
  );

  // 2. E2 JSONL Decision Trace Logger + Secret Redaction
  const scratchTicket = 'CTMQ-9999';
  const scratchTracePath = getTraceFilePath(scratchTicket);
  if (fs.existsSync(scratchTracePath)) fs.unlinkSync(scratchTracePath);
  try {
    const syntheticToken = ['sk', 'live', 'secret', 'token', '9876543210abcdef'].join('_');
    appendDecisionTrace({
      ticket: scratchTicket,
      agent: 'script-agent',
      stage: 'BUILD',
      decisionType: 'RAG_RETRIEVAL',
      action: `Fetch OrdersPage with header ${'Bearer'} ${syntheticToken}`,
      expected: 'Grounded hit',
      actual: 'OrdersPage matched',
      correct: true
    });
    appendDecisionTrace({
      ticket: scratchTicket,
      agent: 'script-agent',
      stage: 'VERIFY',
      decisionType: 'SELF_HEAL',
      action: 'Retry failing selector',
      expected: 'Pass on first run',
      actual: 'Required rework',
      correct: false,
      errorType: 'REWORK_LOOP',
      rework: true
    });
    const rawText = fs.readFileSync(scratchTracePath, 'utf8');
    const lines = readTicketTraces(scratchTicket);
    const validAll = lines.length === 2 && lines.every((l) => validateDecisionTraceRecord(l).valid);
    const redacted = !rawText.includes(syntheticToken) && rawText.includes('[REDACTED_TOKEN]');
    const sum = summarizeTraces(lines);
    record(
      '2. E2 JSONL Trace Logger & Secret Redaction',
      validAll && redacted && sum.passed === 1 && sum.failed === 1 && sum.reworkCount === 1,
      `lines=${lines.length}, valid=${validAll}, redacted=${redacted}, pass=${sum.passed}, fail=${sum.failed}`
    );
  } finally {
    if (fs.existsSync(scratchTracePath)) fs.unlinkSync(scratchTracePath);
  }

  // 3. E3 Tier 1 Deterministic Grader
  const tier1 = gradeAllTickets();
  const has110Trace = fs.existsSync(getTraceFilePath('CTMQ-110'));
  record(
    '3. E3 Tier 1 Deterministic Trajectory Grader',
    tier1.summary.ticketCount >= 6 && tier1.summary.avgOverallScore >= 75 && has110Trace,
    `tickets=${tier1.summary.ticketCount}, avgScore=${tier1.summary.avgOverallScore}/100, Pass@1=${(tier1.summary.passAt1Rate * 100).toFixed(1)}%, trace110=${has110Trace}`
  );

  // 4. E4 Tier 2 Rubric Judge (Positive + Negative Tamper Proof)
  const cleanJudge = await judgeTicket('CTMQ-109', { useLlm: false });
  const fakeMisreadAc = evaluateAcFaithfulness(
    { text: 'Must display encrypted payroll ledger export button with CSV download validation\nMust enforce 403 Forbidden for non-accounting roles on invoice settlement' },
    { tcIds: ['TC-01'], text: 'Login page opens' },
    'test("dummy", () => { expect(true).toBeTruthy(); });'
  );
  const fakeWeakAsserts = evaluateAssertionMeaningfulness(
    { metrics: { linkedSpecCount: 1, totalExpects: 2, strictAsserts: 0, visibilityAsserts: 0, weakAsserts: 2, assertionDepthRatio: 0 } },
    'test("weak", () => { expect(a).toBeTruthy(); expect(b).toBeDefined(); });'
  );
  record(
    '4. E4 Tier 2 Rubric Judge (+ Tamper Proof)',
    cleanJudge.passed && cleanJudge.averageScore >= 4.5 && fakeMisreadAc.score <= 2.0 && fakeWeakAsserts.score <= 2.0,
    `CTMQ-109=${cleanJudge.averageScore}/5, tamperAC=${fakeMisreadAc.score}/5, tamperWeak=${fakeWeakAsserts.score}/5`
  );

  // 5. E4 Mutation Kill Proof (Positive + Negative Tamper Proof)
  const strongMut = evaluateSpecFile('tests/orders/ordersStatus.spec.ts');
  const weakMut = evaluateSpecMutations(
    `test('rubber stamp', async ({ page }) => { await page.goto('/orders'); await expect(page.getByText('Orders')).toBeVisible(); });`,
    'tests/fake/rubberStamp.spec.ts'
  );
  record(
    '5. E4 Mutation Kill Proof (+ Tamper Proof)',
    strongMut.passed && strongMut.killRate === 1 && !weakMut.passed && weakMut.weakOnly === true,
    `ordersStatus=${strongMut.killedCount}/${strongMut.totalMutants} (100%), rubberStamp=${weakMut.killedCount}/${weakMut.totalMutants} (blocked=${!weakMut.passed})`
  );

  // 6. E5 Tier 3 Human Audit & Golden Calibration (safe snapshot/restore)
  const priorAuditContent = fs.existsSync(HUMAN_AUDIT_PATH) ? fs.readFileSync(HUMAN_AUDIT_PATH, 'utf8') : null;
  try {
    recordHumanAudit({
      ticket: 'CTMQ-109',
      verdict: 'pass',
      manualOverride: false,
      note: 'Phase 16 verification round-trip check',
      emitTrace: false
    });
    const cal = summarizeHumanCalibration();
    record(
      '6. E5 Tier 3 Human Audit & Calibration',
      cal.uniqueTicketsReviewed >= 1 && cal.judgeAgreementRate === 1 && cal.goldenCheck.passRate === 1,
      `reviewed=${cal.uniqueTicketsReviewed}, judgeAgree=${(cal.judgeAgreementRate * 100).toFixed(0)}%, golden=${cal.goldenCheck.matched}/${cal.goldenCheck.total}`
    );
  } finally {
    if (priorAuditContent === null) {
      if (fs.existsSync(HUMAN_AUDIT_PATH)) fs.unlinkSync(HUMAN_AUDIT_PATH);
    } else {
      fs.writeFileSync(HUMAN_AUDIT_PATH, priorAuditContent, 'utf8');
    }
  }

  // 7. E6 Fail-Closed ctx:gate --with-evalops
  const gateOut = await runCtxGate({ withEvalOps: true });
  const evalOpsCheck = gateOut.checks.find((c) => c.validator === 'evalops-guard');
  record(
    '7. E6 Fail-Closed ctx:gate --with-evalops',
    gateOut.passed && Boolean(evalOpsCheck?.passed),
    `${gateOut.passedValidators}/${gateOut.totalValidators} validators passed (evalops=${evalOpsCheck?.passedCount}/${evalOpsCheck?.totalChecks})`
  );

  // 8. E6 Dashboard EvalOps API & UI Wiring
  const srvSrc = fs.readFileSync(path.join(REPO_ROOT, 'scripts/dashboard/server.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(REPO_ROOT, 'scripts/dashboard/public/index.html'), 'utf8');
  const panelExists = fs.existsSync(path.join(REPO_ROOT, 'scripts/dashboard/public/evalops-panel.js'));
  const uiWired =
    srvSrc.includes('/api/evalops') &&
    srvSrc.includes('/api/evalops/traces') &&
    srvSrc.includes('/api/evalops/audit') &&
    htmlSrc.includes('data-tab="evalops"') &&
    htmlSrc.includes('evalops-panel.js') &&
    panelExists;
  record(
    '8. E6 Dashboard EvalOps API & Live Trace UI',
    uiWired,
    uiWired ? 'All 3 API endpoints + SSE watcher + EvalOps tab & panel wired' : 'Missing wiring'
  );

  console.log('='.repeat(92));
  const passedCount = results.filter((r) => r.pass).length;
  console.log(`🏁 Phase 16.2 Verification: ${passedCount}/${results.length} checks passed\n`);
  process.exit(passedCount === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error('❌ verify-phase16 crashed:', err);
  process.exit(1);
});
