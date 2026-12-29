#!/usr/bin/env node
/**
 * Phase 16.2 (Milestone E5) — Tier 3 Human Golden Audit & Judge Calibration
 *
 * Provides the Ground-Truth Anchor for EvalOps:
 *   1. Records human review verdicts (`pass` / `fail` / `override`), error taxonomy tags
 *      (`AC_MISREAD`, `RAG_MISS`, `BAD_DECISION`, `REWORK_LOOP`, `WEAK_ASSERTION`, etc.),
 *      and optional triage-classification audits into `.context/human-eval-audit.jsonl`.
 *   2. Computes:
 *      - Human Trust / Acceptance Rate (% AI PRs accepted with zero manual rework)
 *      - Judge-vs-Human Agreement Rate & Confusion Matrix (TP / TN / FP / FN)
 *      - Triage Verdict Accuracy (AI classification vs. Human confirmed category)
 *      - Golden Agent Set calibration check (`scripts/evalops/golden-agent-set.json`)
 *
 * Usage:
 *   npm run eval:audit -- --ticket CTMQ-110 --verdict pass --note "Clean PR, merged without edits"
 *   npm run eval:audit -- --ticket CTMQ-105 --verdict fail --tag REWORK_LOOP --override true --note "Needed 3 heal loops"
 *   npm run eval:audit -- --summary [--json]
 *   npm run eval:audit -- --calibrate [--json]
 */

const fs = require('fs');
const path = require('path');
const {
  EVAL_REPORTS_DIR,
  HUMAN_AUDIT_PATH,
  GOLDEN_AGENT_SET_PATH,
  normalizeTicket,
  normalizeErrorType
} = require('./schema');
const { redactObject } = require('../verify/redact');
const { appendDecisionTrace } = require('./trace-logger');

function readHumanAudits() {
  if (!fs.existsSync(HUMAN_AUDIT_PATH)) return [];
  return fs
    .readFileSync(HUMAN_AUDIT_PATH, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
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
 * Records a human review audit entry into `.context/human-eval-audit.jsonl` and mirrors it
 * into the ticket's `.context/eval-traces/<TICKET>.jsonl`.
 */
function recordHumanAudit(input = {}) {
  const ticket = normalizeTicket(input.ticket);
  const verdict = String(input.verdict || 'pass').toLowerCase() === 'fail' ? 'fail' : 'pass';
  const manualOverride =
    input.manualOverride === true ||
    String(input.manualOverride || '').toLowerCase() === 'true' ||
    verdict === 'fail';
  const errorTag = verdict === 'fail' ? (normalizeErrorType(input.tag) || 'BAD_DECISION') : (normalizeErrorType(input.tag) || null);

  const entry = redactObject({
    id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ts: input.ts || new Date().toISOString(),
    ticket,
    reviewer: String(input.reviewer || 'qa-lead').trim(),
    verdict,
    manualOverride,
    errorTag,
    triageExpected: input.triageExpected ? String(input.triageExpected).toUpperCase() : null,
    triageActual: input.triageActual ? String(input.triageActual).toUpperCase() : null,
    note: String(input.note || '').trim()
  });

  const dir = path.dirname(HUMAN_AUDIT_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(HUMAN_AUDIT_PATH, JSON.stringify(entry) + '\n', 'utf8');

  if (input.emitTrace !== false) {
    appendDecisionTrace({
      ticket,
      agent: `human:${entry.reviewer}`,
      stage: 'EVAL',
      decisionType: 'HUMAN_AUDIT',
      action: `Human PR & quality review: ${entry.note || verdict.toUpperCase()}`,
      expected: 'Accepted without manual override',
      actual: `${verdict.toUpperCase()}${manualOverride ? ' (manual edit/override)' : ' (clean accept)'}`,
      correct: verdict === 'pass' && !manualOverride,
      status: verdict === 'pass' ? 'PASS' : 'FAIL',
      errorType: errorTag,
      rework: manualOverride,
      reason: entry.note
    });
  }

  return entry;
}

/**
 * Loads latest Tier 2 judge verdict for a ticket if `.context/eval-reports/<TICKET>-judge.json` exists.
 */
function loadJudgeReportForTicket(ticket) {
  const file = path.join(EVAL_REPORTS_DIR, `${normalizeTicket(ticket)}-judge.json`);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Summarizes human trust metrics, triage confusion accuracy, and Judge-vs-Human calibration.
 */
function summarizeHumanCalibration() {
  const audits = readHumanAudits();
  // Keep latest audit per ticket for acceptance/calibration math
  const latestByTicket = new Map();
  for (const a of audits) {
    latestByTicket.set(a.ticket, a);
  }
  const latestList = Array.from(latestByTicket.values());

  const totalReviewed = latestList.length;
  const acceptedClean = latestList.filter((a) => a.verdict === 'pass' && !a.manualOverride).length;
  const humanTrustRate =
    totalReviewed > 0 ? Math.round((acceptedClean / totalReviewed) * 1000) / 1000 : null;

  // Judge vs Human Agreement matrix
  const confusion = { tp: 0, tn: 0, fp: 0, fn: 0 };
  let compared = 0;
  let agreed = 0;
  const disagreements = [];

  for (const a of latestList) {
    const judge = loadJudgeReportForTicket(a.ticket);
    if (!judge) continue;
    compared++;
    const humanPass = a.verdict === 'pass';
    const judgePass = Boolean(judge.passed);
    if (humanPass && judgePass) {
      confusion.tp++;
      agreed++;
    } else if (!humanPass && !judgePass) {
      confusion.tn++;
      agreed++;
    } else if (!humanPass && judgePass) {
      confusion.fp++;
      disagreements.push({ ticket: a.ticket, human: 'FAIL', judge: 'PASS', note: a.note });
    } else {
      confusion.fn++;
      disagreements.push({ ticket: a.ticket, human: 'PASS', judge: 'FAIL', note: a.note });
    }
  }

  const judgeAgreementRate = compared > 0 ? Math.round((agreed / compared) * 1000) / 1000 : null;

  // Triage classification accuracy (when human tagged triageExpected & triageActual)
  const triageAudits = audits.filter((a) => a.triageExpected && a.triageActual);
  const triageCorrect = triageAudits.filter((a) => a.triageExpected === a.triageActual).length;
  const triageAccuracy =
    triageAudits.length > 0 ? Math.round((triageCorrect / triageAudits.length) * 1000) / 1000 : null;

  // Error tag distribution from human audits
  const humanErrorTags = Object.create(null);
  for (const a of latestList) {
    if (a.errorTag) humanErrorTags[a.errorTag] = (humanErrorTags[a.errorTag] || 0) + 1;
  }

  // Golden Agent Benchmark alignment check
  let goldenCheck = { loaded: false, total: 0, matched: 0, passRate: null };
  if (fs.existsSync(GOLDEN_AGENT_SET_PATH)) {
    try {
      const golden = JSON.parse(fs.readFileSync(GOLDEN_AGENT_SET_PATH, 'utf8'));
      const cases = golden.cases || [];
      let matched = 0;
      for (const c of cases) {
        const judge = loadJudgeReportForTicket(c.ticket);
        if (!judge) continue;
        const expectedPass = c.expectedVerdict === 'PASS';
        if (Boolean(judge.passed) === expectedPass) matched++;
      }
      goldenCheck = {
        loaded: true,
        total: cases.length,
        matched,
        passRate: cases.length > 0 ? Math.round((matched / cases.length) * 1000) / 1000 : null
      };
    } catch {
      // ignore parse errors
    }
  }

  return {
    totalAuditRecords: audits.length,
    uniqueTicketsReviewed: totalReviewed,
    acceptedClean,
    humanTrustRate,
    judgeCompared: compared,
    judgeAgreed: agreed,
    judgeAgreementRate,
    confusion,
    disagreements,
    triageAuditsCount: triageAudits.length,
    triageAccuracy,
    humanErrorTags,
    goldenCheck,
    recentAudits: audits.slice(-10).reverse()
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const tok = argv[i];
    if (!tok.startsWith('--')) continue;
    const key = tok.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      args[key] = next;
      i++;
    } else {
      args[key] = true;
    }
  }
  return args;
}

if (require.main === module) {
  const args = parseCliArgs(process.argv);

  if (args.summary || args.calibrate || !args.ticket) {
    const summary = summarizeHumanCalibration();
    if (args.json) {
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    }
    console.log('\n🧑‍⚖️ Phase 16.2 — Tier 3 Human Golden Audit & Judge Calibration');
    console.log('='.repeat(84));
    console.log(
      `   Tickets Reviewed: ${summary.uniqueTicketsReviewed} | Clean Accepts: ${summary.acceptedClean} | ` +
        `Human Trust Rate: ${summary.humanTrustRate !== null ? (summary.humanTrustRate * 100).toFixed(1) + '%' : 'N/A'}`
    );
    console.log(
      `   Judge-vs-Human Agreement: ${summary.judgeAgreementRate !== null ? (summary.judgeAgreementRate * 100).toFixed(1) + '%' : 'N/A'} ` +
        `(${summary.judgeAgreed}/${summary.judgeCompared} | TP=${summary.confusion.tp} TN=${summary.confusion.tn} FP=${summary.confusion.fp} FN=${summary.confusion.fn})`
    );
    if (summary.goldenCheck.loaded) {
      console.log(
        `   Golden Agent Set Calibration: ${summary.goldenCheck.matched}/${summary.goldenCheck.total} ` +
          `(${summary.goldenCheck.passRate !== null ? (summary.goldenCheck.passRate * 100).toFixed(1) + '%' : 'N/A'})`
      );
    }
    console.log('='.repeat(84) + '\n');
    process.exit(0);
  }

  const entry = recordHumanAudit({
    ticket: args.ticket,
    verdict: args.verdict || 'pass',
    manualOverride: args.override,
    tag: args.tag,
    reviewer: args.reviewer || 'qa-lead',
    triageExpected: args['triage-expected'],
    triageActual: args['triage-actual'],
    note: args.note || ''
  });

  if (args.json) {
    console.log(JSON.stringify(entry, null, 2));
  } else {
    console.log(
      `✅ Recorded Human Audit for ${entry.ticket}: verdict=${entry.verdict.toUpperCase()} override=${entry.manualOverride}${entry.errorTag ? ` tag=${entry.errorTag}` : ''}`
    );
  }
}

module.exports = {
  readHumanAudits,
  recordHumanAudit,
  summarizeHumanCalibration
};
