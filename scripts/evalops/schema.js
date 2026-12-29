/**
 * Phase 16.2 — EvalOps Canonical Schema, Error Taxonomy & Thresholds
 *
 * Defines the shared data contract across:
 *   - Live JSONL Decision & Eval Traces (`.context/eval-traces/<Ticket>.jsonl`)
 *   - Tier 1 Deterministic Trajectory Grader (`scripts/evalops/grade-trajectory.js`)
 *   - Tier 2 Semantic Rubric Judge & Mutation Probe (`scripts/evalops/judge-rubric.js`, `mutation-probe.js`)
 *   - Tier 3 Human Golden Audit & Calibration (`scripts/evalops/human-audit.js`)
 *   - Fail-Closed EvalOps Gate (`scripts/verify/ctx-gate.js --with-evalops`)
 *   - QA-SDLC Live Dashboard EvalOps UI (`scripts/dashboard/server.js`)
 */

const path = require('path');
const { redactObject } = require('../verify/redact');

const REPO_ROOT = path.resolve(__dirname, '../..');
const EVAL_TRACES_DIR = path.join(REPO_ROOT, '.context', 'eval-traces');
const EVAL_REPORTS_DIR = path.join(REPO_ROOT, '.context', 'eval-reports');
const AGENT_EVAL_HISTORY_PATH = path.join(REPO_ROOT, '.context', 'agent-eval-history.jsonl');
const HUMAN_AUDIT_PATH = path.join(REPO_ROOT, '.context', 'human-eval-audit.jsonl');
const GOLDEN_AGENT_SET_PATH = path.join(__dirname, 'golden-agent-set.json');

/**
 * Standardized AI Agent Error Taxonomy.
 * Every failed or rework decision in JSONL traces, rubric judgments, or human audits
 * maps to one of these canonical codes so trends and root causes aggregate cleanly.
 */
const ERROR_TAXONOMY = Object.freeze({
  RAG_MISS: {
    code: 'RAG_MISS',
    severity: 'medium',
    label: 'Retrieval Gap / Fallback Read',
    description: 'RAG query missed expected context, abstained unexpectedly, or forced fallback exploration/reads.'
  },
  AC_MISREAD: {
    code: 'AC_MISREAD',
    severity: 'critical',
    label: 'Requirement / AC Misread or Omission',
    description: 'Agent misinterpreted or omitted an explicit Jira Acceptance Criterion in test plan or spec.'
  },
  BAD_DECISION: {
    code: 'BAD_DECISION',
    severity: 'high',
    label: 'Incorrect Agent Decision / Classification',
    description: 'Wrong triage classification (app bug vs automation), wrong tool/branch choice, or invalid TC skip.'
  },
  REWORK_LOOP: {
    code: 'REWORK_LOOP',
    severity: 'medium',
    label: 'Rework / Redo Thrash Loop',
    description: 'Agent failed first-pass verification and had to redo edits, re-query RAG, or trigger RCA heal retries.'
  },
  WEAK_ASSERTION: {
    code: 'WEAK_ASSERTION',
    severity: 'critical',
    label: 'Weak / Rubber-Stamp Assertion',
    description: 'Generated spec passes trivially (visibility-only, missing business assertions, or fails mutation kill check).'
  },
  HALLUCINATION: {
    code: 'HALLUCINATION',
    severity: 'critical',
    label: 'Unverified / Hallucinated Fact',
    description: 'Agent assumed an unverified locator, API endpoint, route, or business rule without RAG or live evidence.'
  },
  PROTOCOL_SKIP: {
    code: 'PROTOCOL_SKIP',
    severity: 'high',
    label: 'Mandatory Workflow Gate Skipped',
    description: 'Agent bypassed a required SDLC step (branch safety, manual QA, ctx:gate, index:sync, or diff guard).'
  },
  POM_DUPLICATION: {
    code: 'POM_DUPLICATION',
    severity: 'low',
    label: 'POM / Locator / Data Duplication',
    description: 'Agent duplicated existing Page Object locators/methods or hardcoded test data instead of reusing canonical assets.'
  }
});

const VALID_ERROR_TYPES = new Set(Object.keys(ERROR_TAXONOMY));

const VALID_DECISION_TYPES = new Set([
  'RAG_RETRIEVAL',
  'AC_INTERPRETATION',
  'TC_SEGREGATION',
  'MANUAL_QA_VERDICT',
  'POM_REUSE',
  'SPEC_AUTHORING',
  'FIRST_PASS_RUN',
  'RCA_TRIAGE',
  'SELF_HEAL',
  'DIFF_GUARD',
  'PROTOCOL_GATE',
  'MUTATION_CHECK',
  'SEMANTIC_JUDGE',
  'HUMAN_AUDIT'
]);

const VALID_STAGES = new Set([
  'ORCHESTRATOR',
  'BRANCH',
  'DEFINE',
  'MANUAL_QA',
  'BUILD',
  'VERIFY',
  'SHIP',
  'TRIAGE',
  'EVAL'
]);

/**
 * Default fail-closed thresholds for `ctx:gate --with-evalops`.
 */
const DEFAULT_EVALOPS_THRESHOLDS = Object.freeze({
  minOverallScore: 70,          // 0-100 composite deterministic score
  minProtocolAdherence: 0.80,   // >= 80% mandatory gates followed
  maxCriticalErrors: 0,         // Zero unresolved critical errors (AC_MISREAD, WEAK_ASSERTION, HALLUCINATION)
  maxReworkLoopsPerTicket: 3,   // Aligns with SelfHealGovernor maxHealsPerRun=3
  minAcTraceability: 0.70,      // >= 70% of test-plan TCs reflected in specs
  minRubricScore: 3.5,          // Out of 5.0 for Tier 2 Semantic Judge
  minMutationKillRate: 0.75,    // >= 75% of injected faults caught by spec
  minHumanAgreement: 0.75       // >= 75% Judge-vs-Human agreement when audits exist
});

function normalizeTicket(ticket) {
  const clean = String(ticket || 'UNKNOWN').trim().toUpperCase();
  return clean || 'UNKNOWN';
}

function normalizeErrorType(raw) {
  if (!raw) return null;
  const upper = String(raw).trim().toUpperCase();
  return VALID_ERROR_TYPES.has(upper) ? upper : null;
}

/**
 * Builds and validates one line of `.context/eval-traces/<Ticket>.jsonl`.
 * Automatically applies secret redaction (`redactObject`) before serialization.
 */
function buildDecisionTraceRecord(input = {}) {
  const correct = Boolean(input.correct);
  const status = input.status
    ? String(input.status).toUpperCase()
    : (correct ? 'PASS' : 'FAIL');

  const errorType = correct ? null : (normalizeErrorType(input.errorType) || 'BAD_DECISION');
  const stage = String(input.stage || 'EVAL').toUpperCase();
  const decisionType = String(input.decisionType || 'PROTOCOL_GATE').toUpperCase();

  const rawRecord = {
    id: input.id || `eval_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ts: input.ts || new Date().toISOString(),
    ticket: normalizeTicket(input.ticket),
    agent: String(input.agent || 'evalops').trim(),
    stage: VALID_STAGES.has(stage) ? stage : 'EVAL',
    decisionType: VALID_DECISION_TYPES.has(decisionType) ? decisionType : 'PROTOCOL_GATE',
    action: String(input.action || '').trim(),
    expected: input.expected !== undefined && input.expected !== null ? String(input.expected) : '',
    actual: input.actual !== undefined && input.actual !== null ? String(input.actual) : '',
    correct,
    status: status === 'PASS' || status === 'FAIL' || status === 'WARN' ? status : (correct ? 'PASS' : 'FAIL'),
    errorType,
    rework: Boolean(input.rework),
    score: typeof input.score === 'number' ? Math.round(input.score * 1000) / 1000 : (correct ? 1 : 0),
    reason: String(input.reason || '').trim(),
    evidence: Array.isArray(input.evidence) ? input.evidence.map(String).slice(0, 10) : [],
    meta: input.meta && typeof input.meta === 'object' ? input.meta : {}
  };

  return redactObject(rawRecord);
}

/**
 * Validates an existing trace record object and returns `{ valid, errors }`.
 */
function validateDecisionTraceRecord(rec) {
  const errors = [];
  if (!rec || typeof rec !== 'object') {
    return { valid: false, errors: ['Record must be a non-null JSON object'] };
  }
  if (!rec.ts || typeof rec.ts !== 'string') errors.push('Missing string `ts`');
  if (!rec.ticket || typeof rec.ticket !== 'string') errors.push('Missing string `ticket`');
  if (!rec.agent || typeof rec.agent !== 'string') errors.push('Missing string `agent`');
  if (!VALID_DECISION_TYPES.has(rec.decisionType)) {
    errors.push(`Invalid decisionType "${rec.decisionType}"`);
  }
  if (typeof rec.correct !== 'boolean') errors.push('Missing boolean `correct`');
  if (!['PASS', 'FAIL', 'WARN'].includes(rec.status)) {
    errors.push(`Invalid status "${rec.status}"`);
  }
  if (rec.errorType !== null && rec.errorType !== undefined && !VALID_ERROR_TYPES.has(rec.errorType)) {
    errors.push(`Invalid errorType "${rec.errorType}"`);
  }
  if (!rec.action || typeof rec.action !== 'string') errors.push('Missing non-empty `action`');
  return { valid: errors.length === 0, errors };
}

module.exports = {
  REPO_ROOT,
  EVAL_TRACES_DIR,
  EVAL_REPORTS_DIR,
  AGENT_EVAL_HISTORY_PATH,
  HUMAN_AUDIT_PATH,
  GOLDEN_AGENT_SET_PATH,
  ERROR_TAXONOMY,
  VALID_ERROR_TYPES,
  VALID_DECISION_TYPES,
  VALID_STAGES,
  DEFAULT_EVALOPS_THRESHOLDS,
  normalizeTicket,
  normalizeErrorType,
  buildDecisionTraceRecord,
  validateDecisionTraceRecord
};
