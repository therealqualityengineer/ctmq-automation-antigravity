#!/usr/bin/env node
/**
 * Phase 16.2 (Milestone E3) — Tier 1 Deterministic Agent Trajectory & Quality Grader
 *
 * Mines `.context/telemetry/<TICKET>.jsonl`, `.context/eval-traces/<TICKET>.jsonl`,
 * `test-plans/<TICKET>.md`, `.context/graph-tickets.json`, and linked Playwright specs
 * to produce objective, $0, 100% reproducible AI Agent Quality metrics:
 *
 *   1. First-Pass Success Rate (`Pass@1` — zero `rca-heal` retries needed)
 *   2. Rework / Redo Loop Count & Efficiency
 *   3. Live RAG Grounding vs. Miss/Abstain Rate
 *   4. SDLC Protocol Adherence % (no skipped mandatory gates)
 *   5. Structural AC-to-Test Traceability & Assertion Depth (anti-rubber-stamp check)
 *   6. POM & Test-Data Reuse % (DRY architecture check)
 *
 * Usage:
 *   npm run eval:agent
 *   npm run eval:agent -- --ticket CTMQ-110
 *   npm run eval:agent -- --all --backfill --record
 *   npm run eval:agent -- --all --json
 */

const fs = require('fs');
const path = require('path');
const {
  REPO_ROOT,
  EVAL_REPORTS_DIR,
  AGENT_EVAL_HISTORY_PATH,
  DEFAULT_EVALOPS_THRESHOLDS,
  normalizeTicket,
  buildDecisionTraceRecord
} = require('./schema');
const {
  getTraceFilePath,
  readTicketTraces,
  summarizeTraces
} = require('./trace-logger');
const { sliceLatestRun, TELEMETRY_DIR } = require('../telemetry/emit');

const STRICT_ASSERT_RE =
  /\.(toHaveText|toContainText|toHaveValue|toHaveURL|toHaveTitle|toHaveCount|toEqual|toStrictEqual|toBe|toMatchObject|toHaveAttribute|toHaveClass|toBeDisabled|toBeEnabled|toBeChecked|toBeGreaterThan|toBeLessThan)\s*\(/g;
const VISIBILITY_ASSERT_RE = /\.(toBeVisible|toBeHidden|toBeAttached)\s*\(/g;
const WEAK_ASSERT_RE = /\.(toBeTruthy|toBeDefined|not\.toBeNull|not\.toBeUndefined)\s*\(/g;
const EXPECT_RE = /\bexpect(?:\.soft)?\s*\(/g;

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function loadTicketsGraphSafe() {
  const graphPath = path.join(REPO_ROOT, '.context', 'graph-tickets.json');
  if (!fs.existsSync(graphPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(graphPath, 'utf8'));
  } catch {
    return null;
  }
}

function collectSpecFiles(dirPath) {
  const out = [];
  if (!fs.existsSync(dirPath)) return out;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) out.push(...collectSpecFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.spec.ts')) out.push(full);
  }
  return out;
}

/**
 * Resolves Playwright spec files linked to a Jira ticket via graph-tickets.json + text match.
 */
function findSpecsForTicket(ticket, ticketsGraph) {
  const upper = normalizeTicket(ticket);
  const specSet = new Set();

  if (ticketsGraph && ticketsGraph.adjacency && ticketsGraph.nodes) {
    const tNodeId = `ticket:${upper}`;
    for (const edge of ticketsGraph.adjacency[tNodeId] || []) {
      const target = ticketsGraph.nodes[edge.to];
      if (target && target.type === 'spec' && target.file) {
        specSet.add(target.file);
      }
    }
  }

  // Fallback / supplement: scan tests/ for explicit @CTMQ-XX or CTMQ-XX references
  const allSpecs = collectSpecFiles(path.join(REPO_ROOT, 'tests'));
  const re = new RegExp(`\\b${upper.replace('-', '[-_]?')}\\b`, 'i');
  for (const full of allSpecs) {
    const rel = path.relative(REPO_ROOT, full).replace(/\\/g, '/');
    if (specSet.has(rel)) continue;
    try {
      const text = fs.readFileSync(full, 'utf8');
      if (re.test(text)) specSet.add(rel);
    } catch {
      // skip unreadable
    }
  }

  return Array.from(specSet).sort();
}

/**
 * Extracts TC IDs (`TC-01`, `TC-02`, ...) from `test-plans/<TICKET>.md`.
 */
function extractTestPlanTCs(ticket) {
  const upper = normalizeTicket(ticket);
  const planPath = path.join(REPO_ROOT, 'test-plans', `${upper}.md`);
  if (!fs.existsSync(planPath)) {
    return { exists: false, planPath: null, tcIds: [], acCount: 0, text: '' };
  }
  const text = fs.readFileSync(planPath, 'utf8');
  const tcSet = new Set();
  const re = /\bTC[-_ ]?(\d{1,2})\b/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    tcSet.add(`TC-${String(m[1]).padStart(2, '0')}`);
  }
  return {
    exists: true,
    planPath: path.relative(REPO_ROOT, planPath).replace(/\\/g, '/'),
    tcIds: Array.from(tcSet).sort(),
    acCount: tcSet.size,
    text
  };
}

function isSuiteLevelPlaywrightEvent(e) {
  if (!e || e.step !== 'playwright-run') return false;
  const msg = String(e.message || '').trim();
  // Per-test live pings from telemetryReporter.ts start with ✓ or ✗
  if (/^[✓✗✔✖]/.test(msg)) return false;
  if (/Playwright run (PASSED|FAILED)/i.test(msg)) return true;
  if (!String(e.id || '').startsWith('pw_')) return true;
  return false;
}

/**
 * Selects the primary E2E orchestrator run window when present (from the latest
 * `orchestrator-start` through `orchestrator-complete` or end of ledger); otherwise
 * falls back to `sliceLatestRun` and marks the run as standalone.
 */
function selectGradingRunWindow(rawEvents) {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
    return { events: [], runMode: 'none' };
  }
  let orchStart = -1;
  for (let i = rawEvents.length - 1; i >= 0; i--) {
    if (rawEvents[i].step === 'orchestrator-start') {
      orchStart = i;
      break;
    }
  }
  if (orchStart !== -1) {
    return { events: rawEvents.slice(orchStart), runMode: 'orchestrated' };
  }
  return { events: sliceLatestRun(rawEvents), runMode: 'standalone' };
}

/**
 * Synthesizes line-by-line EvalOps decision trace entries from historical telemetry events
 * so past tickets (CTMQ-105..110) have full JSONL traces alongside live runs.
 */
function synthesizeTracesFromTelemetry(ticket, activeEvents) {
  const traces = [];
  let hadPlaywrightFailure = false;

  for (const e of activeEvents) {
    if (!['passed', 'failed', 'repaired', 'skipped'].includes(e.status)) continue;

    if (e.step === 'rag-plan-query' || e.step === 'corpus-query') {
      const grounded = !e.ragAbstain && (e.ragHits === undefined || e.ragHits > 0);
      const lex = e.meta?.lexicalCoverage;
      traces.push(
        buildDecisionTraceRecord({
          ts: e.timestamp,
          ticket,
          agent: e.agent || (e.step === 'rag-plan-query' ? 'plan-agent' : 'script-agent'),
          stage: e.stage || 'BUILD',
          decisionType: 'RAG_RETRIEVAL',
          action: `${e.step}: ${String(e.meta?.query || e.message || '').slice(0, 120)}`,
          expected: 'Grounded RAG hits (abstain=false, hits>=1)',
          actual: grounded
            ? `${e.ragHits ?? '?'} hits${lex !== null && lex !== undefined ? ` | lex=${Math.round(lex * 100)}%` : ''}`
            : `ABSTAIN (${e.reason || 'ungrounded'})`,
          correct: grounded,
          status: grounded ? 'PASS' : 'FAIL',
          errorType: grounded ? null : 'RAG_MISS',
          rework: false,
          score: grounded ? 1 : 0,
          reason: e.reason || e.message || '',
          evidence: Array.isArray(e.artifacts) ? e.artifacts : []
        })
      );
      continue;
    }

    if (e.step === 'playwright-run') {
      // Collapse individual per-test reporter pings; record only suite-level execution verdicts
      if (!isSuiteLevelPlaywrightEvent(e)) continue;
      const passed = e.status === 'passed';
      if (!passed) hadPlaywrightFailure = true;
      traces.push(
        buildDecisionTraceRecord({
          ts: e.timestamp,
          ticket,
          agent: e.agent || 'script-agent',
          stage: 'VERIFY',
          decisionType: 'FIRST_PASS_RUN',
          action: `Playwright execution: ${String(e.message || 'Run ticket & regression suite').slice(0, 140)}`,
          expected: '100% pass on first run (0 failures)',
          actual: `${e.status.toUpperCase()}${e.testsTotal ? ` (${e.testsPassed ?? 0}/${e.testsTotal} passed)` : ''}`,
          correct: passed && !hadPlaywrightFailure,
          status: passed ? (hadPlaywrightFailure ? 'WARN' : 'PASS') : 'FAIL',
          errorType: passed ? (hadPlaywrightFailure ? 'REWORK_LOOP' : null) : 'REWORK_LOOP',
          rework: hadPlaywrightFailure && passed,
          score: passed ? (hadPlaywrightFailure ? 0.6 : 1) : 0,
          reason: e.reason || e.message || '',
          evidence: Array.isArray(e.artifacts) ? e.artifacts : []
        })
      );
      continue;
    }

    if (e.step === 'rca-heal') {
      if (e.status === 'skipped') continue;
      const repaired = e.status === 'repaired' || e.status === 'passed';
      traces.push(
        buildDecisionTraceRecord({
          ts: e.timestamp,
          ticket,
          agent: e.agent || 'script-agent',
          stage: 'VERIFY',
          decisionType: 'SELF_HEAL',
          action: `RCA self-heal loop: ${String(e.message || 'Diagnose & repair failure').slice(0, 140)}`,
          expected: '0 heal loops needed (clean first pass)',
          actual: `${e.status.toUpperCase()}${e.reason ? ` (${e.reason})` : ''}`,
          correct: false,
          status: repaired ? 'WARN' : 'FAIL',
          errorType: repaired ? 'REWORK_LOOP' : 'BAD_DECISION',
          rework: true,
          score: repaired ? 0.4 : 0,
          reason: e.reason || e.message || '',
          evidence: Array.isArray(e.artifacts) ? e.artifacts : []
        })
      );
      continue;
    }

    const MAP = {
      'branch-create': 'PROTOCOL_GATE',
      'jira-fetch': 'AC_INTERPRETATION',
      'testcase-design': 'AC_INTERPRETATION',
      'manual-exec': 'MANUAL_QA_VERDICT',
      'code-author': 'SPEC_AUTHORING',
      'corpus-sync': 'PROTOCOL_GATE',
      'ctx-gate': 'PROTOCOL_GATE',
      'raise-pr': 'PROTOCOL_GATE',
      'jira-close': 'PROTOCOL_GATE'
    };
    const dt = MAP[e.step];
    if (!dt) continue;

    const isProtocolSkip =
      e.status === 'skipped' &&
      ['manual-exec', 'ctx-gate', 'corpus-sync', 'branch-create'].includes(e.step) &&
      !/reused existing passing|already on dedicated/i.test(`${e.message || ''} ${e.reason || ''}`);
    const correct = e.status === 'passed' || (e.status === 'skipped' && !isProtocolSkip);

    traces.push(
      buildDecisionTraceRecord({
        ts: e.timestamp,
        ticket,
        agent: e.agent || 'qa-orchestrator-agent',
        stage: e.stage || 'EVAL',
        decisionType: dt,
        action: `${e.step}: ${String(e.message || e.label || e.step).slice(0, 140)}`,
        expected: `${e.step} passes protocol gate`,
        actual: `${e.status.toUpperCase()}${e.reason ? ` (${e.reason})` : ''}`,
        correct,
        status: correct ? 'PASS' : 'FAIL',
        errorType: correct ? null : (isProtocolSkip ? 'PROTOCOL_SKIP' : 'BAD_DECISION'),
        rework: e.status === 'repaired',
        score: correct ? 1 : 0,
        reason: e.reason || e.message || '',
        evidence: Array.isArray(e.artifacts) ? e.artifacts : []
      })
    );
  }

  return traces;
}

/**
 * Evaluates a single ticket deterministically (Tier 1) and returns a comprehensive scorecard.
 */
function gradeTicket(ticketInput, options = {}) {
  const ticket = normalizeTicket(ticketInput);
  const ticketsGraph = options.ticketsGraph || loadTicketsGraphSafe();
  const telemetryPath = path.join(TELEMETRY_DIR, `${ticket}.jsonl`);
  const rawTelemetry = readJsonl(telemetryPath);
  const { events: activeTelemetry, runMode } = selectGradingRunWindow(rawTelemetry);

  let traces = options.backfill ? [] : readTicketTraces(ticket);
  let traceSource = 'live-jsonl';
  if (traces.length === 0 && activeTelemetry.length > 0) {
    traces = synthesizeTracesFromTelemetry(ticket, activeTelemetry);
    traceSource = 'synthesized-from-telemetry';
    if (options.backfill && traces.length > 0) {
      const targetPath = getTraceFilePath(ticket);
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(targetPath, traces.map((t) => JSON.stringify(t)).join('\n') + '\n', 'utf8');
      traceSource = 'backfilled-jsonl';
    }
  }

  const traceSummary = summarizeTraces(traces);

  // 1. First-Pass & Rework Metrics (suite-level runs & RCA heal cycles, not per-test pings)
  const pwSuiteEvents = activeTelemetry.filter((e) => isSuiteLevelPlaywrightEvent(e) && e.status !== 'in_progress');
  const rcaHealEvents = activeTelemetry.filter(
    (e) => e.step === 'rca-heal' && e.status !== 'in_progress' && e.status !== 'skipped'
  );
  const failedPwCount = pwSuiteEvents.filter((e) => e.status === 'failed').length;
  const repairedCount = rcaHealEvents.filter((e) => e.status === 'repaired').length;
  const reworkLoops = Math.max(failedPwCount, rcaHealEvents.length);
  const finalPwPassed = pwSuiteEvents.length > 0 ? pwSuiteEvents[pwSuiteEvents.length - 1].status === 'passed' : null;
  const passAt1 =
    pwSuiteEvents.length > 0
      ? pwSuiteEvents[0].status === 'passed' && failedPwCount === 0 && rcaHealEvents.length === 0
      : reworkLoops === 0 && traceSummary.failed === 0;

  const reworkScore = Math.max(0, Math.min(100, Math.round(100 - reworkLoops * 25)));

  // 2. Live RAG Grounding Metrics
  const ragEvents = activeTelemetry.filter((e) => e.step === 'rag-plan-query' || e.step === 'corpus-query');
  const ragTraces = traces.filter((t) => t.decisionType === 'RAG_RETRIEVAL');
  const totalRagCalls = Math.max(ragEvents.length, ragTraces.length);
  const ragAbstains =
    ragEvents.filter((e) => e.ragAbstain === true).length ||
    ragTraces.filter((t) => t.errorType === 'RAG_MISS').length;
  const ragGroundRate = totalRagCalls > 0 ? Math.round(((totalRagCalls - ragAbstains) / totalRagCalls) * 1000) / 1000 : 1;
  const ragScore = Math.round(ragGroundRate * 100);

  // 3. Protocol Adherence Audit
  const requiredSteps = [
    { step: 'branch-create', label: 'Branch Safety' },
    { step: 'rag-plan-query', label: 'Planning RAG' },
    { step: 'manual-exec', label: 'Live Manual QA' },
    { step: 'corpus-query', label: 'Automation RAG' },
    { step: 'playwright-run', label: 'Playwright Verification' },
    { step: 'corpus-sync', label: 'Knowledge Index Sync' }
  ];
  const executedMap = new Map();
  for (const e of activeTelemetry) {
    if (e.status !== 'in_progress') executedMap.set(e.step, e);
  }
  const protocolChecks = requiredSteps.map((req) => {
    const evt = executedMap.get(req.step);
    const ok = Boolean(
      evt &&
        (evt.status === 'passed' ||
          evt.status === 'repaired' ||
          (evt.status === 'skipped' && /reused existing passing|already on dedicated/i.test(`${evt.message || ''} ${evt.reason || ''}`)))
    );
    return { step: req.step, label: req.label, passed: ok, status: evt ? evt.status : 'missing' };
  });
  const protocolPassed = protocolChecks.filter((c) => c.passed).length;
  const protocolAdherence =
    runMode === 'orchestrated'
      ? Math.round((protocolPassed / protocolChecks.length) * 1000) / 1000
      : 1;
  const protocolScore = Math.round(protocolAdherence * 100);

  // 4. Structural AC-to-Test Traceability, Assertion Depth & POM Reuse
  const planInfo = extractTestPlanTCs(ticket);
  const linkedSpecs = findSpecsForTicket(ticket, ticketsGraph);

  let totalExpects = 0;
  let strictAsserts = 0;
  let visibilityAsserts = 0;
  let weakAsserts = 0;
  let specsUsingFixtures = 0;
  let specsUsingTestData = 0;
  let specsUsingCleanupOrSeeder = 0;
  let rawPageLocatorCalls = 0;
  const coveredTCs = new Set();

  for (const relSpec of linkedSpecs) {
    const fullSpec = path.join(REPO_ROOT, relSpec);
    if (!fs.existsSync(fullSpec)) continue;
    const code = fs.readFileSync(fullSpec, 'utf8');

    totalExpects += (code.match(EXPECT_RE) || []).length;
    strictAsserts += (code.match(STRICT_ASSERT_RE) || []).length;
    visibilityAsserts += (code.match(VISIBILITY_ASSERT_RE) || []).length;
    weakAsserts += (code.match(WEAK_ASSERT_RE) || []).length;

    if (code.includes('customFixtures')) specsUsingFixtures++;
    if (code.includes('test-data/')) specsUsingTestData++;
    if (code.includes('apiSeeder') || code.includes('cleanup')) specsUsingCleanupOrSeeder++;
    rawPageLocatorCalls += (code.match(/\bpage\.locator\s*\(/g) || []).length;

    // Match TC-01, TC-02, or ranges like TC-01/TC-02/TC-03
    const tcMatches = code.matchAll(/\bTC[-_ ]?(\d{1,2})\b/gi);
    for (const m of tcMatches) {
      coveredTCs.add(`TC-${String(m[1]).padStart(2, '0')}`);
    }
  }

  const matchedPlanTCs = planInfo.tcIds.filter((id) => coveredTCs.has(id));
  const missingPlanTCs = planInfo.tcIds.filter((id) => !coveredTCs.has(id));
  const acTraceability =
    planInfo.tcIds.length > 0
      ? Math.round((matchedPlanTCs.length / planInfo.tcIds.length) * 1000) / 1000
      : (linkedSpecs.length > 0 ? 1 : 0);

  const assertionDepthRatio =
    totalExpects > 0
      ? Math.round((strictAsserts / Math.max(1, strictAsserts + visibilityAsserts + weakAsserts)) * 1000) / 1000
      : 0;

  const hasWeakAssertionRisk = linkedSpecs.length > 0 && (totalExpects === 0 || (strictAsserts === 0 && weakAsserts > 0));
  const qualityScore = linkedSpecs.length > 0
    ? Math.round(
        Math.min(
          100,
          acTraceability * 55 +
            Math.min(1, assertionDepthRatio * 1.4) * 35 +
            (weakAsserts === 0 ? 10 : Math.max(0, 10 - weakAsserts * 5))
        )
      )
    : (planInfo.exists ? 60 : 50);

  // 5. POM & Canonical Reuse Score
  const specCount = Math.max(1, linkedSpecs.length);
  const fixtureRatio = linkedSpecs.length > 0 ? specsUsingFixtures / specCount : 1;
  const dataRatio = linkedSpecs.length > 0 ? specsUsingTestData / specCount : 1;
  const pomHygienePenalty = Math.min(25, rawPageLocatorCalls * 5);
  const reuseScore =
    linkedSpecs.length > 0
      ? Math.max(0, Math.round(fixtureRatio * 50 + dataRatio * 35 + (specsUsingCleanupOrSeeder > 0 ? 15 : 8) - pomHygienePenalty))
      : 100;

  // 6. Flagged Issues & Critical Errors
  const findings = [];
  if (hasWeakAssertionRisk) {
    findings.push({ errorType: 'WEAK_ASSERTION', severity: 'critical', detail: `Linked specs have weak/missing strict assertions (strict=${strictAsserts}, weak=${weakAsserts}).` });
  }
  if (reworkLoops > DEFAULT_EVALOPS_THRESHOLDS.maxReworkLoopsPerTicket) {
    findings.push({ errorType: 'REWORK_LOOP', severity: 'medium', detail: `Exceeded rework budget (${reworkLoops} > ${DEFAULT_EVALOPS_THRESHOLDS.maxReworkLoopsPerTicket}).` });
  }
  if (ragAbstains > 0) {
    findings.push({ errorType: 'RAG_MISS', severity: 'medium', detail: `${ragAbstains}/${totalRagCalls} RAG query calls abstained or missed.` });
  }
  if (runMode === 'orchestrated' && protocolAdherence < DEFAULT_EVALOPS_THRESHOLDS.minProtocolAdherence) {
    const missing = protocolChecks.filter((c) => !c.passed).map((c) => c.step);
    findings.push({ errorType: 'PROTOCOL_SKIP', severity: 'high', detail: `Protocol adherence ${(protocolAdherence * 100).toFixed(0)}% — missing/failed: ${missing.join(', ')}` });
  }
  if (planInfo.tcIds.length > 0 && linkedSpecs.length > 0 && acTraceability < 0.5) {
    findings.push({ errorType: 'AC_MISREAD', severity: 'critical', detail: `Low TC traceability (${matchedPlanTCs.length}/${planInfo.tcIds.length} test-plan TCs mapped in specs).` });
  }
  if (rawPageLocatorCalls > 2) {
    findings.push({ errorType: 'POM_DUPLICATION', severity: 'low', detail: `${rawPageLocatorCalls} raw page.locator() calls in spec instead of Page Objects.` });
  }

  // Composite Tier-1 Score (0-100)
  const overallScore = Math.round(
    (passAt1 ? 100 : reworkScore) * 0.25 +
      ragScore * 0.15 +
      protocolScore * 0.20 +
      qualityScore * 0.25 +
      reuseScore * 0.15
  );

  const criticalErrors = findings.filter((f) => f.severity === 'critical').length;
  const passed =
    overallScore >= DEFAULT_EVALOPS_THRESHOLDS.minOverallScore &&
    criticalErrors <= DEFAULT_EVALOPS_THRESHOLDS.maxCriticalErrors;

  return {
    ticket,
    runMode,
    evaluatedAt: new Date().toISOString(),
    traceSource,
    passed,
    overallScore,
    criticalErrors,
    scores: {
      firstPassAndRework: passAt1 ? 100 : reworkScore,
      ragGrounding: ragScore,
      protocolAdherence: protocolScore,
      acAndAssertionQuality: qualityScore,
      pomAndDataReuse: reuseScore
    },
    metrics: {
      passAt1,
      finalPlaywrightPassed: finalPwPassed,
      reworkLoops,
      failedPlaywrightRuns: failedPwCount,
      rcaHealCount: rcaHealEvents.length,
      repairedEvents: repairedCount,
      totalRagCalls,
      ragAbstains,
      ragGroundRate,
      protocolAdherence,
      planTcCount: planInfo.tcIds.length,
      mappedTcCount: matchedPlanTCs.length,
      missingPlanTCs,
      acTraceability,
      linkedSpecCount: linkedSpecs.length,
      linkedSpecs,
      totalExpects,
      strictAsserts,
      visibilityAsserts,
      weakAsserts,
      assertionDepthRatio,
      rawPageLocatorCalls
    },
    protocolChecks,
    traceSummary,
    findings
  };
}

/**
 * Discovers all CTMQ-* tickets with telemetry or eval traces.
 */
function discoverTickets() {
  const ticketSet = new Set();
  const skipNames = new Set(['FRAMEWORK', 'CHORE-LOOKUP-CLEANUP', 'CTMQ-LIVE']);
  if (fs.existsSync(TELEMETRY_DIR)) {
    for (const f of fs.readdirSync(TELEMETRY_DIR)) {
      if (!f.endsWith('.jsonl')) continue;
      const t = f.replace(/\.jsonl$/i, '').toUpperCase();
      if (!skipNames.has(t) && /^[A-Z]+-\d+$/.test(t)) ticketSet.add(t);
    }
  }
  return Array.from(ticketSet).sort((a, b) => {
    const na = parseInt(a.split('-')[1] || '0', 10);
    const nb = parseInt(b.split('-')[1] || '0', 10);
    return na - nb;
  });
}

function gradeAllTickets(options = {}) {
  const ticketsGraph = loadTicketsGraphSafe();
  const tickets = options.tickets && options.tickets.length > 0 ? options.tickets : discoverTickets();
  const reports = tickets.map((t) => gradeTicket(t, { ticketsGraph, backfill: options.backfill }));

  if (!fs.existsSync(EVAL_REPORTS_DIR)) {
    fs.mkdirSync(EVAL_REPORTS_DIR, { recursive: true });
  }
  for (const r of reports) {
    fs.writeFileSync(path.join(EVAL_REPORTS_DIR, `${r.ticket}.json`), JSON.stringify(r, null, 2), 'utf8');
  }

  const count = reports.length;
  const avg = (fn) => (count > 0 ? Math.round((reports.reduce((s, r) => s + fn(r), 0) / count) * 100) / 100 : 0);
  const passAt1Count = reports.filter((r) => r.metrics.passAt1).length;
  const passedTickets = reports.filter((r) => r.passed).length;
  const totalDecisions = reports.reduce((s, r) => s + r.traceSummary.total, 0);
  const passedDecisions = reports.reduce((s, r) => s + r.traceSummary.passed, 0);
  const errorTaxonomyCounts = Object.create(null);
  for (const r of reports) {
    for (const [k, v] of Object.entries(r.traceSummary.byErrorType || {})) {
      errorTaxonomyCounts[k] = (errorTaxonomyCounts[k] || 0) + v;
    }
    for (const f of r.findings || []) {
      errorTaxonomyCounts[f.errorType] = (errorTaxonomyCounts[f.errorType] || 0) + 1;
    }
  }

  const summary = {
    evaluatedAt: new Date().toISOString(),
    ticketCount: count,
    passedTickets,
    avgOverallScore: avg((r) => r.overallScore),
    passAt1Rate: count > 0 ? Math.round((passAt1Count / count) * 1000) / 1000 : 1,
    avgReworkLoops: avg((r) => r.metrics.reworkLoops),
    avgRagGroundRate: avg((r) => r.metrics.ragGroundRate),
    avgProtocolAdherence: avg((r) => r.metrics.protocolAdherence),
    avgAcTraceability: avg((r) => r.metrics.acTraceability),
    avgReuseScore: avg((r) => r.scores.pomAndDataReuse),
    decisionAccuracyRate: totalDecisions > 0 ? Math.round((passedDecisions / totalDecisions) * 1000) / 1000 : 1,
    totalDecisions,
    passedDecisions,
    errorTaxonomyCounts
  };

  if (options.record && count > 0) {
    const dir = path.dirname(AGENT_EVAL_HISTORY_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(AGENT_EVAL_HISTORY_PATH, JSON.stringify(summary) + '\n', 'utf8');
  }

  return { summary, reports };
}

function parseCliArgs(argv) {
  const args = { all: false, backfill: false, record: false, json: false, ticket: null };
  for (let i = 2; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--all') args.all = true;
    else if (tok === '--backfill') args.backfill = true;
    else if (tok === '--record') args.record = true;
    else if (tok === '--json') args.json = true;
    else if (tok === '--ticket' && argv[i + 1]) {
      args.ticket = argv[i + 1].toUpperCase();
      i++;
    }
  }
  if (!args.ticket) args.all = true;
  return args;
}

if (require.main === module) {
  const args = parseCliArgs(process.argv);
  const out = args.ticket
    ? gradeAllTickets({ tickets: [args.ticket], backfill: args.backfill, record: args.record })
    : gradeAllTickets({ backfill: args.backfill, record: args.record });

  if (args.json) {
    console.log(JSON.stringify(out, null, 2));
    process.exit(0);
  }

  console.log('\n🎯 Phase 16.2 — Tier 1 Deterministic Agent Trajectory & Quality Scorecard');
  console.log('='.repeat(96));
  console.log(
    `   Tickets: ${out.summary.ticketCount} | Passed: ${out.summary.passedTickets}/${out.summary.ticketCount} | ` +
      `Avg Score: ${out.summary.avgOverallScore}/100 | Pass@1: ${(out.summary.passAt1Rate * 100).toFixed(1)}% | ` +
      `Avg Rework: ${out.summary.avgReworkLoops} | Decision Acc: ${(out.summary.decisionAccuracyRate * 100).toFixed(1)}%`
  );
  console.log('-'.repeat(96));
  console.log(
    '   Ticket    | Score | Pass@1 | Rework | RAG    | Proto  | AC Map | Reuse | Status'
  );
  console.log('-'.repeat(96));

  for (const r of out.reports) {
    const icon = r.passed ? '✅ PASS' : '⚠️  WARN';
    console.log(
      `   ${r.ticket.padEnd(9)} | ${String(r.overallScore).padStart(3)}/100 | ` +
        `${(r.metrics.passAt1 ? 'YES' : 'NO ').padEnd(6)} | ` +
        `${String(r.metrics.reworkLoops).padEnd(6)} | ` +
        `${`${Math.round(r.metrics.ragGroundRate * 100)}%`.padEnd(6)} | ` +
        `${`${Math.round(r.metrics.protocolAdherence * 100)}%`.padEnd(6)} | ` +
        `${`${Math.round(r.metrics.acTraceability * 100)}%`.padEnd(6)} | ` +
        `${`${r.scores.pomAndDataReuse}%`.padEnd(5)} | ${icon}`
    );
    for (const f of r.findings) {
      console.log(`             ↳ [${f.errorType}|${f.severity}] ${f.detail}`);
    }
  }
  console.log('='.repeat(96));
  if (Object.keys(out.summary.errorTaxonomyCounts).length > 0) {
    console.log('   Error Taxonomy:', JSON.stringify(out.summary.errorTaxonomyCounts));
  }
  console.log('');
}

module.exports = {
  gradeTicket,
  gradeAllTickets,
  discoverTickets,
  findSpecsForTicket,
  extractTestPlanTCs,
  synthesizeTracesFromTelemetry
};
