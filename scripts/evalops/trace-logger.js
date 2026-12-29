#!/usr/bin/env node
/**
 * Phase 16.2 (Milestone E2) — Live Line-by-Line JSONL Decision & Eval Trace Logger
 *
 * Appends 1 validated, secret-redacted JSON object per line to:
 *   `.context/eval-traces/<TICKET>.jsonl`
 *
 * Every line captures an AI agent decision, expected vs. actual outcome, boolean
 * `correct` (`true`/`false`), `status` (`PASS`/`FAIL`/`WARN`), canonical `errorType`
 * from `ERROR_TAXONOMY`, and `rework` flag — enabling live streaming inspection in
 * the QA-SDLC Dashboard (`:5174`) and automated Trajectory/EvalOps scoring.
 *
 * CLI Usage:
 *   npm run eval:trace -- --ticket CTMQ-111 --agent script-agent --stage BUILD \
 *     --type RAG_RETRIEVAL --action "Fetch OrdersPage locators" \
 *     --expected "Grounded POM hit" --actual "OrdersPage + 2 methods" \
 *     --correct true
 *
 *   node scripts/evalops/trace-logger.js --summary CTMQ-111
 *   node scripts/evalops/trace-logger.js --tail CTMQ-111 --limit 20
 */

const fs = require('fs');
const path = require('path');
const {
  EVAL_TRACES_DIR,
  normalizeTicket,
  buildDecisionTraceRecord,
  validateDecisionTraceRecord
} = require('./schema');

function ensureTracesDir() {
  if (!fs.existsSync(EVAL_TRACES_DIR)) {
    fs.mkdirSync(EVAL_TRACES_DIR, { recursive: true });
  }
}

function getTraceFilePath(ticket) {
  return path.join(EVAL_TRACES_DIR, `${normalizeTicket(ticket)}.jsonl`);
}

/**
 * Appends one graded decision record to `.context/eval-traces/<TICKET>.jsonl`.
 */
function appendDecisionTrace(input = {}) {
  ensureTracesDir();
  const record = buildDecisionTraceRecord(input);
  const check = validateDecisionTraceRecord(record);
  if (!check.valid) {
    throw new Error(`Invalid EvalOps trace record: ${check.errors.join('; ')}`);
  }
  const filePath = getTraceFilePath(record.ticket);
  fs.appendFileSync(filePath, JSON.stringify(record) + '\n', 'utf8');
  return { record, filePath };
}

/**
 * Reads all JSONL decision trace records for a ticket.
 */
function readTicketTraces(ticket) {
  const filePath = getTraceFilePath(ticket);
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8');
  const out = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // Skip malformed partial line gracefully
    }
  }
  return out;
}

/**
 * Lists all tickets that have `.context/eval-traces/<TICKET>.jsonl` files, newest first.
 */
function listAllTraceTickets() {
  if (!fs.existsSync(EVAL_TRACES_DIR)) return [];
  return fs
    .readdirSync(EVAL_TRACES_DIR)
    .filter((f) => f.endsWith('.jsonl'))
    .map((f) => {
      const fullPath = path.join(EVAL_TRACES_DIR, f);
      const stat = fs.statSync(fullPath);
      return {
        ticket: f.replace(/\.jsonl$/i, '').toUpperCase(),
        file: fullPath,
        mtimeMs: stat.mtimeMs,
        sizeBytes: stat.size
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/**
 * Computes aggregate accuracy, rework, and error-taxonomy counts over trace records.
 */
function summarizeTraces(traces = []) {
  const total = traces.length;
  let passed = 0;
  let failed = 0;
  let warned = 0;
  let reworkCount = 0;
  const byErrorType = Object.create(null);
  const byDecisionType = Object.create(null);
  const byAgent = Object.create(null);

  for (const t of traces) {
    if (t.status === 'WARN') warned++;
    else if (t.correct) passed++;
    else failed++;

    if (t.rework) reworkCount++;

    if (t.errorType) {
      byErrorType[t.errorType] = (byErrorType[t.errorType] || 0) + 1;
    }

    const dt = t.decisionType || 'UNKNOWN';
    if (!byDecisionType[dt]) byDecisionType[dt] = { total: 0, passed: 0, failed: 0 };
    byDecisionType[dt].total++;
    if (t.correct) byDecisionType[dt].passed++;
    else byDecisionType[dt].failed++;

    const ag = t.agent || 'unknown';
    if (!byAgent[ag]) byAgent[ag] = { total: 0, passed: 0, failed: 0, rework: 0 };
    byAgent[ag].total++;
    if (t.correct) byAgent[ag].passed++;
    else byAgent[ag].failed++;
    if (t.rework) byAgent[ag].rework++;
  }

  const accuracyRate = total > 0 ? Math.round((passed / total) * 10000) / 10000 : 1;
  return {
    total,
    passed,
    failed,
    warned,
    reworkCount,
    accuracyRate,
    byErrorType,
    byDecisionType,
    byAgent
  };
}

function parseCliArgs(argv) {
  const args = { evidence: [] };
  for (let i = 2; i < argv.length; i++) {
    const tok = argv[i];
    if (!tok.startsWith('--')) continue;
    const key = tok.slice(2);
    const next = argv[i + 1];
    if (key === 'evidence' && next && !next.startsWith('--')) {
      args.evidence.push(next);
      i++;
    } else if (next !== undefined && !next.startsWith('--')) {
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

  if (args.summary) {
    const ticket = typeof args.summary === 'string' ? args.summary : args.ticket;
    const traces = readTicketTraces(ticket);
    const summary = summarizeTraces(traces);
    if (args.json) {
      console.log(JSON.stringify({ ticket: normalizeTicket(ticket), summary }, null, 2));
    } else {
      console.log(`\n📜 EvalOps Decision Trace Summary — ${normalizeTicket(ticket)}`);
      console.log(
        `   Decisions: ${summary.total} | PASS: ${summary.passed} | FAIL: ${summary.failed} | Rework: ${summary.reworkCount} | Accuracy: ${(summary.accuracyRate * 100).toFixed(1)}%`
      );
      if (Object.keys(summary.byErrorType).length > 0) {
        console.log('   Error Taxonomy:', JSON.stringify(summary.byErrorType));
      }
    }
    process.exit(0);
  }

  if (args.tail) {
    const ticket = typeof args.tail === 'string' ? args.tail : args.ticket;
    const limit = Number(args.limit || 20);
    const traces = readTicketTraces(ticket).slice(-limit);
    for (const t of traces) {
      const badge = t.correct ? '✅ PASS (true) ' : '❌ FAIL (false)';
      const err = t.errorType ? ` [${t.errorType}]` : '';
      const rw = t.rework ? ' [REWORK]' : '';
      console.log(`${t.ts} | ${badge} | ${t.agent} | ${t.decisionType}${err}${rw} — ${t.action}`);
    }
    process.exit(0);
  }

  if (!args.ticket || !args.action) {
    console.error(
      'Usage: node scripts/evalops/trace-logger.js --ticket <ID> --agent <name> --stage <STAGE> --type <DECISION_TYPE> --action "<desc>" --correct <true|false> [--expected "..."] [--actual "..."] [--error-type <CODE>] [--rework]'
    );
    process.exit(1);
  }

  const correct =
    args.correct === true ||
    String(args.correct || '').toLowerCase() === 'true' ||
    String(args.status || '').toUpperCase() === 'PASS';

  const { record, filePath } = appendDecisionTrace({
    ticket: args.ticket,
    agent: args.agent || 'evalops',
    stage: args.stage || 'EVAL',
    decisionType: args.type || args.decisionType || 'PROTOCOL_GATE',
    action: args.action,
    expected: args.expected || '',
    actual: args.actual || '',
    correct,
    status: args.status,
    errorType: args['error-type'] || args.errorType || null,
    rework: Boolean(args.rework && String(args.rework).toLowerCase() !== 'false'),
    score: args.score !== undefined ? Number(args.score) : undefined,
    reason: args.reason || '',
    evidence: args.evidence
  });

  if (args.json) {
    console.log(JSON.stringify(record));
  } else {
    console.log(
      `📝 [EvalTrace] ${record.ticket} | ${record.status} (correct=${record.correct}) | ${record.decisionType} → ${path.relative(process.cwd(), filePath)}`
    );
  }
}

module.exports = {
  getTraceFilePath,
  appendDecisionTrace,
  readTicketTraces,
  listAllTraceTickets,
  summarizeTraces
};
