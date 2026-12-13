#!/usr/bin/env node
/**
 * QA-SDLC Live Telemetry Emitter
 *
 * Usage:
 *   node scripts/telemetry/emit.js \
 *     --ticket CTMQ-78 \
 *     --agent script-agent \
 *     --stage BUILD \
 *     --step corpus-query \
 *     --status passed \
 *     --duration 12 \
 *     --message "Matched BaseTempFormPage, AddTempPage, TempDetailPage" \
 *     --reused 14 \
 *     --artifact ".context/code-corpus.json"
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '../..');
const TELEMETRY_DIR = path.join(ROOT_DIR, '.context', 'telemetry');
const MAX_TELEMETRY_RUNS = 10;

const STEP_LABELS = {
  'orchestrator-start': 'QA Orchestrator Agent Started',
  'orchestrator-halt': 'QA Orchestrator Agent Halted (Blocker/Bug)',
  'orchestrator-complete': 'QA Orchestrator Agent Completed E2E',
  'jira-fetch': 'Jira Fetch & Story Analysis',
  'rag-plan-query': 'Hybrid RAG Query (--scope planning)',
  'blueprint-read': 'Hybrid RAG (Planning) & Blueprint',
  'testcase-design': 'QA Test Case Design (EP/BVA)',
  'subtask-sync': 'Sync Sub-task & RAG Index',
  'branch-create': 'Safe Branch Creation (CB)',
  'manual-exec': 'Live Manual QA Verification (Browser)',
  'findings-sync': 'Save Live Ground-Truth Report',
  'corpus-query': 'Hybrid RAG Query (--scope automation)',
  'gotchas-check': 'Gotchas Memory Check',
  'code-author': 'Page Object & Spec Authoring',
  'playwright-run': 'Playwright Suite Execution',
  'triage-ingest': 'Ingest Monocart Failure Report',
  'triage-verify': 'Live Failure Reproduction & Verification',
  'rca-heal': 'RCA, Governor & Diff Guard Heal',
  'bug-report': 'Real Bug Report & Jira Filing',
  'corpus-sync': '3-Corpus + Vectors + Graph + Tags Sync',
  'ctx-gate': 'Fail-Closed Gate, Diff Guard & RAG Eval',
  'raise-pr': 'Commit & Raise Pull Request',
  'jira-close': 'Complete Sub-task & Close Ticket (CL)'
};

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

function getCurrentBranch() {
  try {
    return execSync('git rev-parse --abbrev-ref HEAD', {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'ignore']
    })
      .toString()
      .trim();
  } catch {
    return 'main';
  }
}

function inferTicketFromBranch(branch) {
  const match = branch.match(/([A-Z]+-\d+)/i);
  return match ? match[1].toUpperCase() : 'CTMQ-LIVE';
}

const EARLY_STAGE_ORDER = {
  BRANCH: 1,
  DEFINE: 2,
  MANUAL_QA: 3,
  BUILD: 4,
  VERIFY: 5,
  SHIP: 6
};

/**
 * Slices a ticket's append-only ledger down to ONLY the active/latest run so that
 * re-running an agent or orchestrator on an existing ticket resets all unexecuted
 * stages to "Waiting" instead of showing stale "Passed" badges from previous runs.
 */
function sliceLatestRun(rawEvents) {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) return [];

  // 1. Always start from the most recent explicit run-start / orchestrator-start / reset marker.
  let startIdx = 0;
  for (let i = rawEvents.length - 1; i >= 0; i--) {
    const e = rawEvents[i];
    if (e.step === 'orchestrator-start' || e.step === 'run-start' || e.runReset === true) {
      startIdx = i;
      break;
    }
  }

  let sliced = rawEvents.slice(startIdx);

  // 2. If a previous run finished (orchestrator-complete or jira-close passed) and
  //    new run events were appended afterward without orchestrator-start (e.g. standalone re-run),
  //    start the active run right after that completed closure event.
  //    NOTE: Never split between `jira-close` and the immediately following `orchestrator-complete`
  //    (they are the final two closure events of the SAME run!).
  const CLOSURE_STEPS = new Set(['orchestrator-complete', 'orchestrator-halt', 'jira-close']);
  for (let i = sliced.length - 1; i >= 0; i--) {
    const e = sliced[i];
    if (
      (e.step === 'orchestrator-complete' || e.step === 'jira-close') &&
      e.status === 'passed' &&
      i < sliced.length - 1
    ) {
      const trailingEvents = sliced.slice(i + 1);
      const hasNonClosureTrailing = trailingEvents.some((te) => !CLOSURE_STEPS.has(te.step));
      if (hasNonClosureTrailing) {
        sliced = trailingEvents;
        break;
      }
    }
  }

  // 3. If a previous run reached SHIP:raise-pr (passed) and after >= 30 minutes a new
  //    earlier-stage event (BRANCH/DEFINE/MANUAL_QA/BUILD) arrives without orchestrator-start,
  //    treat that event as the start of a fresh run.
  for (let i = sliced.length - 1; i >= 0; i--) {
    const e = sliced[i];
    if (e.step === 'raise-pr' && e.status === 'passed' && i < sliced.length - 1) {
      const nextEvt = sliced[i + 1];
      const prevMs = new Date(e.timestamp || 0).getTime();
      const nextMs = new Date(nextEvt.timestamp || 0).getTime();
      const stageRank = EARLY_STAGE_ORDER[(nextEvt.stage || '').toUpperCase()] || 99;
      if (stageRank <= 4 && nextMs - prevMs >= 30 * 60 * 1000) {
        sliced = sliced.slice(i + 1);
        break;
      }
    }
  }

  return sliced;
}

function readExistingEvents(ledgerFile) {
  if (!fs.existsSync(ledgerFile)) return [];
  return fs
    .readFileSync(ledgerFile, 'utf8')
    .split('\n')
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

function computeElapsedSeconds(existingEvents, step, nowIso) {
  const activeRunEvents = sliceLatestRun(existingEvents);
  const nowMs = new Date(nowIso).getTime();
  if (Number.isNaN(nowMs) || activeRunEvents.length === 0) return 15;

  // Prefer matching in_progress event for the same step within the current run
  for (let i = activeRunEvents.length - 1; i >= 0; i--) {
    const prev = activeRunEvents[i];
    if (prev.step === step && prev.status === 'in_progress' && prev.timestamp) {
      const diffSec = Math.round((nowMs - new Date(prev.timestamp).getTime()) / 1000);
      if (diffSec > 0 && diffSec < 1800) return diffSec;
    }
  }

  // Otherwise use elapsed time since the most recent event in the current run
  const lastEvt = activeRunEvents[activeRunEvents.length - 1];
  if (lastEvt && lastEvt.timestamp) {
    const diffSec = Math.round((nowMs - new Date(lastEvt.timestamp).getTime()) / 1000);
    if (diffSec > 0 && diffSec < 1800) return diffSec;
  }

  return 15;
}

function emitEvent(rawInput = {}) {
  if (!fs.existsSync(TELEMETRY_DIR)) {
    fs.mkdirSync(TELEMETRY_DIR, { recursive: true });
  }

  const branch = rawInput.branch || getCurrentBranch();
  const ticket = (rawInput.ticket || process.env.TICKET_ID || inferTicketFromBranch(branch)).toUpperCase();
  const ledgerFile = path.join(TELEMETRY_DIR, `${ticket}.jsonl`);
  if (rawInput.reset && fs.existsSync(ledgerFile)) {
    fs.unlinkSync(ledgerFile);
  }
  const existingEvents = readExistingEvents(ledgerFile);

  const timestamp = rawInput.timestamp || new Date().toISOString();
  const step = rawInput.step || 'step-update';
  const status = rawInput.status || 'passed'; // in_progress | passed | skipped | failed | repaired | waiting

  let durationSec;
  if (rawInput.duration !== undefined) {
    durationSec = Number(rawInput.duration);
  } else if (status === 'skipped') {
    durationSec = 0;
  } else if (status === 'passed' || status === 'repaired' || status === 'failed') {
    durationSec = computeElapsedSeconds(existingEvents, step, timestamp);
  }

  const event = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp,
    ticket,
    branch,
    agent: rawInput.agent || 'script-agent',
    stage: (rawInput.stage || 'BUILD').toUpperCase(),
    step,
    label: rawInput.label || STEP_LABELS[step] || step,
    status,
    durationSec,
    message: rawInput.message || '',
    reason: rawInput.reason || '',
    reusedCount: rawInput.reused !== undefined ? Number(rawInput.reused) : undefined,
    newCount: rawInput.created !== undefined ? Number(rawInput.created) : undefined,
    testsTotal: rawInput.testsTotal !== undefined ? Number(rawInput.testsTotal) : undefined,
    testsPassed: rawInput.testsPassed !== undefined ? Number(rawInput.testsPassed) : undefined,
    testsFailed: rawInput.testsFailed !== undefined ? Number(rawInput.testsFailed) : undefined,
    rcaAttempt: rawInput.rcaAttempt !== undefined ? Number(rawInput.rcaAttempt) : undefined,
    ragScope: rawInput.ragScope || undefined,
    ragProviders: rawInput.ragProviders || undefined,
    ragHits: rawInput.ragHits !== undefined ? Number(rawInput.ragHits) : undefined,
    ragAbstain: rawInput.ragAbstain !== undefined ? Boolean(rawInput.ragAbstain) : undefined,
    ragDuplicates: rawInput.ragDuplicates !== undefined ? Number(rawInput.ragDuplicates) : undefined,
    artifacts: rawInput.artifact
      ? String(rawInput.artifact)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : []
  };

  fs.appendFileSync(ledgerFile, JSON.stringify(event) + '\n', 'utf8');

  // Enforce rolling retention cap: keep only the last N ticket runs (including current active ticket)
  pruneTelemetryHistory(MAX_TELEMETRY_RUNS, ticket);

  // Update active state pointer so dashboard knows the most recently active ticket
  const stateFile = path.join(TELEMETRY_DIR, 'active-state.json');
  const activeState = {
    activeTicket: ticket,
    activeBranch: branch,
    lastAgent: event.agent,
    lastStage: event.stage,
    lastStep: event.step,
    lastStatus: event.status,
    updatedAt: event.timestamp
  };
  fs.writeFileSync(stateFile, JSON.stringify(activeState, null, 2), 'utf8');

  return event;
}

/**
 * Returns the latest event timestamp (ms) recorded inside a ticket's .jsonl ledger.
 */
function getLedgerLatestTimestampMs(filePath) {
  try {
    const events = readExistingEvents(filePath);
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i]?.timestamp) {
        const ms = new Date(events[i].timestamp).getTime();
        if (!Number.isNaN(ms)) return ms;
      }
    }
    return fs.statSync(filePath).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * Retains only the most recent `maxRuns` ticket telemetry `.jsonl` ledgers (including `keepTicket`).
 * Deletes older `.jsonl` files automatically so dashboard history stays focused on the last N runs.
 */
function pruneTelemetryHistory(maxRuns = MAX_TELEMETRY_RUNS, keepTicket = null) {
  if (!fs.existsSync(TELEMETRY_DIR)) return [];
  const files = fs.readdirSync(TELEMETRY_DIR).filter((f) => f.endsWith('.jsonl'));
  if (files.length <= maxRuns) return [];

  const keepUpper = keepTicket ? String(keepTicket).trim().toUpperCase() : null;
  const ranked = files.map((file) => {
    const tId = file.replace(/\.jsonl$/, '').toUpperCase();
    const fullPath = path.join(TELEMETRY_DIR, file);
    return {
      file,
      ticket: tId,
      fullPath,
      latestMs: getLedgerLatestTimestampMs(fullPath),
      pinned: keepUpper && tId === keepUpper
    };
  });

  // Sort newest-first; always keep the active/pinned ticket at the top
  ranked.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return b.latestMs - a.latestMs;
  });

  const toDelete = ranked.slice(maxRuns);
  const removed = [];
  for (const item of toDelete) {
    try {
      fs.unlinkSync(item.fullPath);
      removed.push(item.ticket);
    } catch {
      // ignore unlink errors
    }
  }
  return removed;
}

if (require.main === module) {
  const args = parseArgs(process.argv);
  const emitted = emitEvent(args);
  console.log(
    `[QA-SDLC Telemetry] ${emitted.ticket} | ${emitted.agent} | ${emitted.stage}:${emitted.step} -> ${emitted.status.toUpperCase()}`
  );
}

module.exports = {
  emitEvent,
  sliceLatestRun,
  pruneTelemetryHistory,
  getLedgerLatestTimestampMs,
  MAX_TELEMETRY_RUNS,
  TELEMETRY_DIR,
  STEP_LABELS
};
