#!/usr/bin/env node
/**
 * Phase 8.1 — Self-Heal Governor (`scripts/triage/heal-governor.js`)
 *
 * Mechanical circuit-breaker and assertion-integrity guard for AI self-healing loops
 * (`script-agent`, `triage-agent`, and CI failure triage).
 *
 * Enforces:
 *   - maxHealsPerRun:      3       (hard cap on heal attempts per run)
 *   - maxHealMsPerRun:     300000  (5-minute cumulative heal wall-clock budget)
 *   - noProgressLimit:     2       (halts if N consecutive attempts produce identical error fingerprint)
 *   - quarantineThreshold: 3       (flags test for quarantine after >= 3 failures/flakes)
 *   - Assertion-Weakening Guard:   forbids removing/downgrading assertions, wrapping expect() in
 *                                  silent catches, adding test.skip/fixme without approval, or
 *                                  injecting hard sleeps > 2000ms.
 *
 * CLI usage:
 *   node scripts/triage/heal-governor.js status [--json]
 *   node scripts/triage/heal-governor.js check-diff [--base <ref>] [--json]
 *   node scripts/triage/heal-governor.js quarantine-list [--json]
 *   node scripts/triage/heal-governor.js reset-run
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '../../');
const CONTEXT_DIR = path.join(REPO_ROOT, '.context');
const HEAL_STATE_PATH = path.join(CONTEXT_DIR, 'heal-state.json');
const QUARANTINE_PATH = path.join(CONTEXT_DIR, 'quarantine.json');

const DEFAULT_POLICY = Object.freeze({
  maxHealsPerRun: 3,
  maxHealMsPerRun: 300000,
  noProgressLimit: 2,
  quarantineThreshold: 3,
  maxAllowedSleepMs: 2000
});

const STRICT_MATCHERS_RE =
  /\b(toHaveText|toContainText|toHaveValue|toHaveURL|toHaveTitle|toHaveCount|toEqual|toStrictEqual|toBe|toBeVisible|toBeHidden|toBeEnabled|toBeDisabled|toBeChecked|toHaveAttribute|toHaveClass|toMatchObject)\s*\(/;

const WEAK_MATCHERS_RE = /\b(toBeTruthy|toBeDefined|not\.toBeNull|not\.toBeUndefined)\s*\(/;

/**
 * Compute a stable error fingerprint by stripping volatile timestamps, IDs, and durations.
 */
function fingerprintError(errorText) {
  const normalized = String(errorText || '')
    .replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '')
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, '<TS>')
    .replace(/\b\d+(?:\.\d+)?\s*(?:ms|s)\b/gi, '<DUR>')
    .replace(/_\d{5,}/g, '_<ID>')
    .replace(/\b\d{6,}\b/g, '<NUM>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

/**
 * Inspect a unified git diff string for forbidden assertion weakening or sneaky test bypasses.
 * Returns { allowed: boolean, violations: Array<{ rule, file, line, detail }> }
 */
function inspectDiffForAssertionWeakening(diffText, policy = DEFAULT_POLICY) {
  const violations = [];
  if (!diffText || !diffText.trim()) {
    return { allowed: true, violations };
  }

  const lines = diffText.split(/\r?\n/);
  let currentFile = 'unknown';
  let removedExpectsInHunk = [];
  let addedExpectsInHunk = [];

  function flushHunk() {
    if (removedExpectsInHunk.length === 0) {
      addedExpectsInHunk = [];
      return;
    }

    // 1. Strict matcher replaced by weak matcher in the same hunk
    const removedStrict = removedExpectsInHunk.filter((l) => STRICT_MATCHERS_RE.test(l));
    const addedWeak = addedExpectsInHunk.filter((l) => WEAK_MATCHERS_RE.test(l));
    if (removedStrict.length > 0 && addedWeak.length > 0) {
      violations.push({
        rule: 'ASSERTION_DOWNGRADE',
        file: currentFile,
        detail: `Strict assertion downgraded to weak matcher (${addedWeak[0].trim().slice(0, 100)})`
      });
    }

    // 2. Net deletion of assertions inside tests/ or pages/
    if (
      (currentFile.startsWith('tests/') || currentFile.startsWith('pages/')) &&
      addedExpectsInHunk.length < removedExpectsInHunk.length
    ) {
      violations.push({
        rule: 'ASSERTION_DELETED',
        file: currentFile,
        detail: `Removed ${removedExpectsInHunk.length} expect() assertion(s) while only adding ${addedExpectsInHunk.length} in hunk.`
      });
    }

    removedExpectsInHunk = [];
    addedExpectsInHunk = [];
  }

  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      flushHunk();
      const match = line.match(/ b\/(.+)$/);
      currentFile = match ? match[1].trim() : 'unknown';
      continue;
    }
    if (line.startsWith('@@ ')) {
      flushHunk();
      continue;
    }
    if (line.startsWith('--- ') || line.startsWith('+++ ')) {
      continue;
    }

    const isTestOrPage = currentFile.startsWith('tests/') || currentFile.startsWith('pages/');

    if (line.startsWith('-')) {
      const content = line.slice(1);
      if (isTestOrPage && /\bexpect(?:\.soft)?\s*\(/.test(content)) {
        removedExpectsInHunk.push(content);
      }
      continue;
    }

    if (line.startsWith('+')) {
      const content = line.slice(1);
      if (isTestOrPage) {
        if (/\bexpect(?:\.soft)?\s*\(/.test(content)) {
          addedExpectsInHunk.push(content);
        }

        // 3. Silent catch on expect()
        if (/\bexpect(?:\.soft)?\s*\([\s\S]*\.catch\s*\(/.test(content)) {
          violations.push({
            rule: 'SILENT_ASSERTION_CATCH',
            file: currentFile,
            detail: `Assertion wrapped with .catch(): ${content.trim().slice(0, 100)}`
          });
        }

        // 4. Newly introduced test.skip / test.fixme / test.only
        if (/\btest(?:\.describe)?\.(skip|fixme|only)\s*\(/.test(content)) {
          violations.push({
            rule: 'UNAPPROVED_TEST_BYPASS',
            file: currentFile,
            detail: `Introduced test bypass (${content.trim().slice(0, 100)}). Use quarantine workflow instead.`
          });
        }

        // 5. Hard sleep > policy.maxAllowedSleepMs
        const sleepMatch = content.match(/\bwaitForTimeout\s*\(\s*(\d+)\s*\)/);
        if (sleepMatch && Number(sleepMatch[1]) > policy.maxAllowedSleepMs) {
          violations.push({
            rule: 'EXCESSIVE_HARD_SLEEP',
            file: currentFile,
            detail: `Added waitForTimeout(${sleepMatch[1]}) exceeding ${policy.maxAllowedSleepMs}ms limit.`
          });
        }
      }
    }
  }

  flushHunk();
  return {
    allowed: violations.length === 0,
    violations
  };
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

class SelfHealGovernor {
  constructor(options = {}) {
    this.policy = { ...DEFAULT_POLICY, ...(options.policy || {}) };
    this.statePath = options.statePath || HEAL_STATE_PATH;
    this.quarantinePath = options.quarantinePath || QUARANTINE_PATH;
    this.state = this.loadState(options.runId);
  }

  loadState(runId) {
    const existing = readJsonSafe(this.statePath, null);
    if (existing && (!runId || existing.runId === runId)) {
      return existing;
    }
    return {
      runId: runId || `run_${Date.now()}`,
      startedAt: new Date().toISOString(),
      healsAttempted: 0,
      healsSucceeded: 0,
      totalHealMs: 0,
      consecutiveNoProgress: 0,
      lastFingerprint: null,
      haltedReason: null,
      attempts: []
    };
  }

  saveState() {
    writeJsonSafe(this.statePath, this.state);
  }

  resetRun(runId) {
    this.state = {
      runId: runId || `run_${Date.now()}`,
      startedAt: new Date().toISOString(),
      healsAttempted: 0,
      healsSucceeded: 0,
      totalHealMs: 0,
      consecutiveNoProgress: 0,
      lastFingerprint: null,
      haltedReason: null,
      attempts: []
    };
    this.saveState();
    return this.state;
  }

  /**
   * Check whether another self-heal attempt is permitted under current budgets & failure state.
   */
  canAttemptHeal(context = {}) {
    const reasons = [];

    if (context.classification === 'REAL_APP_BUG') {
      reasons.push('REAL_APP_BUG_FORBIDDEN: Real application bugs must never be auto-healed.');
    }
    if (this.state.healsAttempted >= this.policy.maxHealsPerRun) {
      reasons.push(
        `MAX_HEALS_EXCEEDED: ${this.state.healsAttempted}/${this.policy.maxHealsPerRun} heals used in this run.`
      );
    }
    if (this.state.totalHealMs >= this.policy.maxHealMsPerRun) {
      reasons.push(
        `MAX_HEAL_TIME_EXCEEDED: ${this.state.totalHealMs}ms >= ${this.policy.maxHealMsPerRun}ms budget.`
      );
    }
    if (this.state.consecutiveNoProgress >= this.policy.noProgressLimit) {
      reasons.push(
        `NO_PROGRESS_HALT: ${this.state.consecutiveNoProgress} consecutive attempts yielded the same error fingerprint (${this.state.lastFingerprint}).`
      );
    }
    if (context.diffText) {
      const diffCheck = inspectDiffForAssertionWeakening(context.diffText, this.policy);
      if (!diffCheck.allowed) {
        for (const v of diffCheck.violations) {
          reasons.push(`${v.rule}: [${v.file}] ${v.detail}`);
        }
      }
    }

    const allowed = reasons.length === 0;
    if (!allowed && !this.state.haltedReason) {
      this.state.haltedReason = reasons[0];
      this.saveState();
    }

    return {
      allowed,
      reasons,
      remainingHeals: Math.max(0, this.policy.maxHealsPerRun - this.state.healsAttempted),
      remainingMs: Math.max(0, this.policy.maxHealMsPerRun - this.state.totalHealMs)
    };
  }

  /**
   * Record the outcome of a heal attempt and update circuit-breaker counters.
   */
  recordAttempt({ testId, spec, errorText, durationMs = 0, succeeded = false, diffText = '' }) {
    const diffCheck = inspectDiffForAssertionWeakening(diffText, this.policy);
    if (!diffCheck.allowed) {
      this.state.haltedReason = `ASSERTION_WEAKENING_BLOCKED: ${diffCheck.violations[0].detail}`;
      this.saveState();
      return { accepted: false, diffCheck, state: this.state };
    }

    const fp = succeeded ? null : fingerprintError(errorText);
    this.state.healsAttempted += 1;
    this.state.totalHealMs += Math.max(0, Number(durationMs) || 0);

    if (succeeded) {
      this.state.healsSucceeded += 1;
      this.state.consecutiveNoProgress = 0;
      this.state.lastFingerprint = null;
    } else {
      if (fp && fp === this.state.lastFingerprint) {
        this.state.consecutiveNoProgress += 1;
      } else {
        this.state.consecutiveNoProgress = 1;
        this.state.lastFingerprint = fp;
      }
    }

    this.state.attempts.push({
      timestamp: new Date().toISOString(),
      testId: testId || 'unknown',
      spec: spec || 'unknown',
      durationMs: Math.max(0, Number(durationMs) || 0),
      succeeded: Boolean(succeeded),
      errorFingerprint: fp
    });

    this.saveState();
    return { accepted: true, diffCheck, state: this.state };
  }

  /**
   * Evaluate whether a test has crossed `quarantineThreshold` failures/flakes and record it.
   */
  evaluateQuarantine({ testKey, spec, title, failureCount, flakeCount = 0, reason = '' }) {
    const totalIncidents = (Number(failureCount) || 0) + (Number(flakeCount) || 0);
    const shouldQuarantine = totalIncidents >= this.policy.quarantineThreshold;

    const ledger = readJsonSafe(this.quarantinePath, {
      updatedAt: null,
      threshold: this.policy.quarantineThreshold,
      entries: {}
    });

    if (shouldQuarantine) {
      const existing = ledger.entries[testKey];
      ledger.entries[testKey] = {
        testKey,
        spec,
        title,
        failureCount: Number(failureCount) || 0,
        flakeCount: Number(flakeCount) || 0,
        totalIncidents,
        reason: reason || 'Exceeded quarantine threshold',
        firstQuarantinedAt: existing?.firstQuarantinedAt || new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
        status: 'quarantined'
      };
      ledger.updatedAt = new Date().toISOString();
      ledger.threshold = this.policy.quarantineThreshold;
      writeJsonSafe(this.quarantinePath, ledger);
    }

    return {
      shouldQuarantine,
      totalIncidents,
      threshold: this.policy.quarantineThreshold,
      entry: ledger.entries[testKey] || null
    };
  }

  getQuarantineList() {
    const ledger = readJsonSafe(this.quarantinePath, {
      updatedAt: null,
      threshold: this.policy.quarantineThreshold,
      entries: {}
    });
    return {
      updatedAt: ledger.updatedAt,
      threshold: ledger.threshold || this.policy.quarantineThreshold,
      count: Object.keys(ledger.entries || {}).length,
      entries: Object.values(ledger.entries || {}).sort((a, b) => b.totalIncidents - a.totalIncidents)
    };
  }
}

function getWorkingTreeDiff(baseRef) {
  try {
    const cmd = baseRef ? `git diff ${baseRef} -- tests/ pages/` : 'git diff HEAD -- tests/ pages/';
    return execSync(cmd, { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
  } catch {
    return '';
  }
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'status';
  const asJson = args.includes('--json');
  const governor = new SelfHealGovernor();

  if (cmd === 'reset-run') {
    const state = governor.resetRun();
    if (asJson) console.log(JSON.stringify(state, null, 2));
    else console.log(`✅ Reset Self-Heal Governor run state (${state.runId})`);
    return;
  }

  if (cmd === 'check-diff') {
    const baseIdx = args.indexOf('--base');
    const baseRef = baseIdx !== -1 ? args[baseIdx + 1] : null;
    const ticketIdx = args.indexOf('--ticket');
    let ticketId = ticketIdx !== -1 ? args[ticketIdx + 1] : null;
    if (!ticketId) {
      try {
        const br = execSync('git rev-parse --abbrev-ref HEAD', { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
          .toString('utf8')
          .trim();
        const m = br.match(/([A-Z]+-\d+)/i);
        if (m) ticketId = m[1].toUpperCase();
      } catch {
        ticketId = null;
      }
    }
    const diffText = getWorkingTreeDiff(baseRef);
    const result = inspectDiffForAssertionWeakening(diffText, governor.policy);
    if (ticketId) {
      try {
        const { appendDecisionTrace } = require('../evalops/trace-logger');
        appendDecisionTrace({
          ticket: ticketId,
          agent: 'heal-governor',
          stage: 'VERIFY',
          decisionType: 'DIFF_GUARD',
          action: 'Inspect git diff for assertion weakening or silent test bypasses',
          expected: '0 assertion-integrity violations',
          actual: result.allowed ? '0 violations (PASS)' : `${result.violations.length} violation(s) blocked`,
          correct: result.allowed,
          status: result.allowed ? 'PASS' : 'FAIL',
          errorType: result.allowed ? null : 'WEAK_ASSERTION',
          rework: false,
          reason: result.allowed ? 'All assertions preserved cleanly' : result.violations.map(v => `${v.rule}@${v.file}`).join('; ')
        });
      } catch {
        // Never break diff guard on trace failure
      }
    }
    if (asJson) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.allowed) {
      console.log('✅ Self-Heal Governor diff guard PASSED — zero assertion weakening detected.');
    } else {
      console.error('❌ Self-Heal Governor diff guard BLOCKED changes:');
      for (const v of result.violations) {
        console.error(`   • [${v.rule}] ${v.file}: ${v.detail}`);
      }
    }
    process.exit(result.allowed ? 0 : 1);
  }

  if (cmd === 'quarantine-list') {
    const list = governor.getQuarantineList();
    if (asJson) console.log(JSON.stringify(list, null, 2));
    else {
      console.log(`\n🛡️  Quarantined Tests (${list.count}, threshold >= ${list.threshold}):`);
      if (list.count === 0) console.log('   (none)');
      for (const e of list.entries) {
        console.log(`   • ${e.spec} — ${e.title} (failures=${e.failureCount}, flakes=${e.flakeCount})`);
      }
    }
    return;
  }

  const check = governor.canAttemptHeal();
  const quarantine = governor.getQuarantineList();
  const payload = {
    policy: governor.policy,
    state: governor.state,
    budgetStatus: check,
    quarantineCount: quarantine.count
  };

  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log('\n🛡️  Phase 8.1 — Self-Heal Governor Status');
    console.log(`   Run ID:        ${governor.state.runId}`);
    console.log(`   Heals Used:    ${governor.state.healsAttempted}/${governor.policy.maxHealsPerRun}`);
    console.log(`   Heal Time:     ${governor.state.totalHealMs}ms / ${governor.policy.maxHealMsPerRun}ms`);
    console.log(`   No-Progress:   ${governor.state.consecutiveNoProgress}/${governor.policy.noProgressLimit}`);
    console.log(`   Quarantined:   ${quarantine.count} (threshold >= ${governor.policy.quarantineThreshold})`);
    console.log(`   Can Heal Now:  ${check.allowed ? 'YES' : 'NO (' + check.reasons.join('; ') + ')'}`);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  DEFAULT_POLICY,
  SelfHealGovernor,
  fingerprintError,
  inspectDiffForAssertionWeakening
};
