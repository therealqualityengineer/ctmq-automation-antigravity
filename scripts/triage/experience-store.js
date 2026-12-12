#!/usr/bin/env node
/**
 * Phase 8.2 — Auto-Captured Experience Store & Selector Bandit (`scripts/triage/experience-store.js`)
 *
 * Persists append-only, content-addressed (`merge=union`-safe) learning ledgers:
 *   1. `.context/experience-store.jsonl` — both winning exemplars (`kind: 'win'`) AND
 *      failure/flake counter-examples (`kind: 'counter_example'`).
 *   2. `.context/selector-bandit.jsonl`  — per-page / per-locator reliability observations
 *      scored with a Beta-Binomial posterior reliability & confidence model.
 *
 * Wired into:
 *   - `utils/telemetryReporter.ts` (auto-captures every Playwright test end)
 *   - `scripts/triage/analyze-failures.js` (correlates CI failures with past wins/counter-examples)
 *   - `scripts/dashboard/server.js` (powers Flake Leaderboard & Selector Bandit Confidence panels)
 *
 * CLI usage:
 *   node scripts/triage/experience-store.js sync [--report reports/test-summary.json]
 *   node scripts/triage/experience-store.js summary [--json]
 *   node scripts/triage/experience-store.js bandit [--page <PageObject>] [--json]
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { redactSecrets: redactString } = require('../verify/redact');
const { fingerprintError, DEFAULT_POLICY } = require('./heal-governor');

const REPO_ROOT = path.resolve(__dirname, '../../');
const CONTEXT_DIR = path.join(REPO_ROOT, '.context');
const EXPERIENCE_STORE_PATH = path.join(CONTEXT_DIR, 'experience-store.jsonl');
const SELECTOR_BANDIT_PATH = path.join(CONTEXT_DIR, 'selector-bandit.jsonl');
const CODE_CORPUS_PATH = path.join(CONTEXT_DIR, 'code-corpus.json');
const DEFAULT_REPORT_PATH = path.join(REPO_ROOT, 'reports', 'test-summary.json');

function ensureDir(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function contentAddress(prefix, parts) {
  const hash = crypto
    .createHash('sha256')
    .update(parts.map((p) => String(p ?? '')).join('|'))
    .digest('hex')
    .slice(0, 12);
  return `${prefix}_${hash}`;
}

function normalizeSpecPath(specRaw) {
  if (!specRaw) return 'unknown';
  return String(specRaw)
    .replace(/\\/g, '/')
    .replace(/:\d+:\d+$/, '')
    .replace(/^.*?(tests\/)/, '$1')
    .trim();
}

/**
 * Extract Playwright locator expressions from error logs, step titles, or call logs.
 */
function extractLocatorsFromText(text) {
  if (!text) return [];
  const src = String(text);
  const found = new Set();

  const patterns = [
    /waiting for locator\((['"`])(.+?)\1\)/gi,
    /strict mode violation:\s*locator\((['"`])(.+?)\1\)/gi,
    /\b(getByRole|getByLabel|getByTestId|getByText|getByPlaceholder)\(([^)\n]{1,120})\)/g,
    /\blocator\((['"`])([^'"`\n]{2,120})\1\)/g
  ];

  for (const re of patterns) {
    let m;
    while ((m = re.exec(src)) !== null) {
      let expr = '';
      if (m[0].startsWith('getBy')) {
        expr = `${m[1]}(${m[2].trim()})`;
      } else if (m[2]) {
        expr = `locator('${m[2].trim()}')`;
      }
      if (expr && expr.length <= 140) {
        found.add(redactString(expr));
      }
    }
  }

  return Array.from(found);
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
  const items = [];
  for (const line of lines) {
    try {
      items.push(JSON.parse(line));
    } catch {
      // skip malformed line
    }
  }
  return items;
}

function appendJsonl(filePath, record) {
  ensureDir(filePath);
  fs.appendFileSync(filePath, JSON.stringify(record) + '\n', 'utf8');
}

/**
 * Record a winning exemplar or failure/flake counter-example into `.context/experience-store.jsonl`.
 */
function recordExperience(entry, options = {}) {
  const storePath = options.storePath || EXPERIENCE_STORE_PATH;
  const spec = normalizeSpecPath(entry.spec);
  const title = redactString(String(entry.title || 'Untitled test').trim());
  const outcome = String(entry.outcome || 'passed').toLowerCase();
  const retries = Math.max(0, Number(entry.retries || 0));
  const durationMs = Math.max(0, Math.round(Number(entry.durationMs || 0)));
  const isCounterExample = outcome !== 'passed' || retries > 0;
  const kind = isCounterExample ? 'counter_example' : 'win';
  const cleanError = isCounterExample ? redactString(String(entry.errorText || '').slice(0, 500)) : '';
  const errorFingerprint = isCounterExample && cleanError ? fingerprintError(cleanError) : null;
  const locators = Array.isArray(entry.locators)
    ? entry.locators
    : extractLocatorsFromText(`${cleanError}\n${(entry.failedSteps || []).join('\n')}`);
  const runKey = entry.runKey || new Date().toISOString().slice(0, 16);

  const id = contentAddress('exp', [
    kind,
    spec,
    title,
    outcome,
    retries,
    errorFingerprint || 'clean',
    runKey
  ]);

  const record = {
    id,
    kind,
    timestamp: entry.timestamp || new Date().toISOString(),
    spec,
    title,
    suite: entry.suite ? redactString(String(entry.suite)) : undefined,
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    outcome,
    flaky: outcome === 'passed' && retries > 0,
    retries,
    durationMs,
    category: entry.category || (isCounterExample ? 'Failure' : 'Clean Pass'),
    errorFingerprint,
    errorSnippet: cleanError ? cleanError.slice(0, 240) : undefined,
    locators,
    source: entry.source || 'playwright-reporter'
  };

  // Avoid duplicate write when exact content-addressed id already exists in file
  if (options.dedupe !== false) {
    const existing = readJsonl(storePath);
    if (existing.some((e) => e.id === id)) {
      return { written: false, record };
    }
  }

  appendJsonl(storePath, record);
  return { written: true, record };
}

/**
 * Record a selector reliability observation into `.context/selector-bandit.jsonl`.
 */
function recordSelectorObservation(obs, options = {}) {
  const banditPath = options.banditPath || SELECTOR_BANDIT_PATH;
  const page = String(obs.page || 'UnknownPage').trim();
  const selector = redactString(String(obs.selector || '').trim());
  if (!selector) return { written: false, record: null };

  const outcome = obs.outcome === 'failure' || obs.outcome === 'retry' ? obs.outcome : 'success';
  const durationMs = Math.max(0, Math.round(Number(obs.durationMs || 0)));
  const runKey = obs.runKey || new Date().toISOString().slice(0, 16);

  const id = contentAddress('sel', [page, selector, outcome, obs.spec || '', runKey]);
  const record = {
    id,
    timestamp: obs.timestamp || new Date().toISOString(),
    page,
    spec: obs.spec ? normalizeSpecPath(obs.spec) : undefined,
    selector,
    strategy: classifyLocatorStrategy(selector),
    outcome,
    durationMs,
    source: obs.source || 'runtime'
  };

  if (options.dedupe !== false) {
    const existing = readJsonl(banditPath);
    if (existing.some((e) => e.id === id)) {
      return { written: false, record };
    }
  }

  appendJsonl(banditPath, record);
  return { written: true, record };
}

function classifyLocatorStrategy(selector) {
  const s = String(selector || '');
  if (s.includes('getByRole')) return 'role';
  if (s.includes('getByLabel')) return 'label';
  if (s.includes('getByTestId')) return 'testid';
  if (s.includes('getByPlaceholder')) return 'placeholder';
  if (s.includes('getByText')) return 'text';
  if (s.includes('xpath=') || s.includes('//')) return 'xpath';
  return 'css';
}

/**
 * Summarize `.context/experience-store.jsonl` into wins, counter-examples, and a Flake Leaderboard.
 */
function summarizeExperienceStore(options = {}) {
  const storePath = options.storePath || EXPERIENCE_STORE_PATH;
  const quarantineThreshold = options.quarantineThreshold || DEFAULT_POLICY.quarantineThreshold;
  const raw = readJsonl(storePath);

  // Deduplicate by content-addressed id (safe after git merge=union)
  const seen = new Map();
  for (const row of raw) {
    if (row && row.id) seen.set(row.id, row);
  }
  const records = Array.from(seen.values()).sort((a, b) =>
    String(a.timestamp || '').localeCompare(String(b.timestamp || ''))
  );

  let wins = 0;
  let counterExamples = 0;
  let totalFlakes = 0;
  let totalFailures = 0;

  const byTest = new Map();
  const bySpec = new Map();

  for (const r of records) {
    if (r.kind === 'win') wins++;
    else counterExamples++;

    const testKey = `${r.spec}::${r.title}`;
    if (!byTest.has(testKey)) {
      byTest.set(testKey, {
        testKey,
        spec: r.spec,
        title: r.title,
        runs: 0,
        wins: 0,
        failures: 0,
        flakes: 0,
        lastOutcome: r.outcome,
        lastSeenAt: r.timestamp,
        lastError: null,
        lastFingerprint: null
      });
    }
    const stat = byTest.get(testKey);
    stat.runs++;
    stat.lastOutcome = r.outcome;
    stat.lastSeenAt = r.timestamp;

    if (r.kind === 'win') {
      stat.wins++;
    } else if (r.flaky) {
      stat.flakes++;
      totalFlakes++;
    } else {
      stat.failures++;
      totalFailures++;
      stat.lastError = r.errorSnippet || stat.lastError;
      stat.lastFingerprint = r.errorFingerprint || stat.lastFingerprint;
    }

    if (!bySpec.has(r.spec)) {
      bySpec.set(r.spec, { spec: r.spec, runs: 0, wins: 0, failures: 0, flakes: 0 });
    }
    const sp = bySpec.get(r.spec);
    sp.runs++;
    if (r.kind === 'win') sp.wins++;
    else if (r.flaky) sp.flakes++;
    else sp.failures++;
  }

  const flakeLeaderboard = Array.from(byTest.values())
    .filter((t) => t.failures > 0 || t.flakes > 0)
    .map((t) => {
      const incidents = t.failures + t.flakes;
      const instabilityPct = t.runs > 0 ? Math.round((incidents / t.runs) * 100) : 0;
      return {
        ...t,
        incidents,
        instabilityPct,
        quarantineRecommended: incidents >= quarantineThreshold
      };
    })
    .sort((a, b) => b.incidents - a.incidents || b.instabilityPct - a.instabilityPct);

  const recentCounterExamples = records
    .filter((r) => r.kind === 'counter_example')
    .slice(-15)
    .reverse();

  return {
    totalRecords: records.length,
    wins,
    counterExamples,
    totalFailures,
    totalFlakes,
    winRatePct: records.length > 0 ? Math.round((wins / records.length) * 1000) / 10 : 100,
    uniqueSpecs: bySpec.size,
    uniqueTests: byTest.size,
    quarantineCandidates: flakeLeaderboard.filter((x) => x.quarantineRecommended).length,
    flakeLeaderboard: flakeLeaderboard.slice(0, 20),
    recentCounterExamples
  };
}

/**
 * Compute Beta-Binomial / UCB1 Selector Bandit rankings from `.context/selector-bandit.jsonl`.
 */
function summarizeSelectorBandit(options = {}) {
  const banditPath = options.banditPath || SELECTOR_BANDIT_PATH;
  const pageFilter = options.page ? String(options.page).toLowerCase() : null;
  const raw = readJsonl(banditPath);

  const seen = new Map();
  for (const row of raw) {
    if (row && row.id) seen.set(row.id, row);
  }
  const observations = Array.from(seen.values());

  const arms = new Map();
  let totalPulls = 0;

  for (const obs of observations) {
    if (pageFilter && !String(obs.page || '').toLowerCase().includes(pageFilter)) continue;
    const key = `${obs.page}::${obs.selector}`;
    if (!arms.has(key)) {
      arms.set(key, {
        page: obs.page,
        selector: obs.selector,
        strategy: obs.strategy || classifyLocatorStrategy(obs.selector),
        successes: 0,
        failures: 0,
        retries: 0,
        totalDurationMs: 0,
        lastSeenAt: obs.timestamp
      });
    }
    const arm = arms.get(key);
    if (obs.outcome === 'failure') arm.failures++;
    else if (obs.outcome === 'retry') arm.retries++;
    else arm.successes++;
    arm.totalDurationMs += Number(obs.durationMs || 0);
    if (obs.timestamp && obs.timestamp > (arm.lastSeenAt || '')) {
      arm.lastSeenAt = obs.timestamp;
    }
    totalPulls++;
  }

  const ranked = Array.from(arms.values()).map((arm) => {
    const pulls = arm.successes + arm.failures + arm.retries;
    // Prior favors semantic locators slightly (Beta(2, 1) for role/label/testid vs Beta(1, 1) for css/xpath)
    const semanticPrior = ['role', 'label', 'testid'].includes(arm.strategy) ? 2 : 1;
    const alpha = semanticPrior + arm.successes;
    const beta = 1 + arm.failures + 0.5 * arm.retries;
    const reliability = alpha / (alpha + beta);
    const variance = (alpha * beta) / (Math.pow(alpha + beta, 2) * (alpha + beta + 1));
    const confidence = Math.max(0, Math.min(1, 1 - Math.sqrt(variance) * 2));
    const ucb1 = reliability + Math.sqrt((2 * Math.log(Math.max(2, totalPulls))) / Math.max(1, pulls));

    let tier = 'STABLE';
    if (arm.failures >= 2 || (arm.failures >= 1 && reliability < 0.65)) tier = 'FRAGILE';
    else if (arm.failures >= 1 || arm.retries >= 1) tier = 'WATCH';
    else if (
      (reliability >= 0.8 && pulls >= 2) ||
      (['role', 'label', 'testid'].includes(arm.strategy) && pulls >= 1)
    ) {
      tier = 'ROCK_SOLID';
    }

    return {
      page: arm.page,
      selector: arm.selector,
      strategy: arm.strategy,
      pulls,
      successes: arm.successes,
      failures: arm.failures,
      retries: arm.retries,
      reliabilityPct: Math.round(reliability * 1000) / 10,
      confidencePct: Math.round(confidence * 1000) / 10,
      ucb1Score: Math.round(ucb1 * 1000) / 1000,
      tier,
      avgDurationMs: pulls > 0 ? Math.round(arm.totalDurationMs / pulls) : 0,
      lastSeenAt: arm.lastSeenAt
    };
  });

  // Sort fragile / watch first for triage visibility, or by reliability
  const byRisk = [...ranked].sort((a, b) => a.reliabilityPct - b.reliabilityPct || b.failures - a.failures);
  const byReliability = [...ranked].sort(
    (a, b) => b.reliabilityPct - a.reliabilityPct || b.pulls - a.pulls
  );

  // Page-level summary
  const byPageMap = new Map();
  for (const r of ranked) {
    if (!byPageMap.has(r.page)) {
      byPageMap.set(r.page, { page: r.page, selectors: 0, fragile: 0, watch: 0, reliabilitySum: 0 });
    }
    const p = byPageMap.get(r.page);
    p.selectors++;
    if (r.tier === 'FRAGILE') p.fragile++;
    if (r.tier === 'WATCH') p.watch++;
    p.reliabilitySum += r.reliabilityPct;
  }

  const pageSummaries = Array.from(byPageMap.values())
    .map((p) => ({
      page: p.page,
      selectors: p.selectors,
      fragile: p.fragile,
      watch: p.watch,
      avgReliabilityPct: Math.round((p.reliabilitySum / Math.max(1, p.selectors)) * 10) / 10
    }))
    .sort((a, b) => a.avgReliabilityPct - b.avgReliabilityPct);

  const strategyCounts = {};
  for (const r of ranked) {
    strategyCounts[r.strategy] = (strategyCounts[r.strategy] || 0) + 1;
  }

  const overallReliabilityPct =
    ranked.length > 0
      ? Math.round((ranked.reduce((s, r) => s + r.reliabilityPct, 0) / ranked.length) * 10) / 10
      : 100;

  return {
    totalObservations: observations.length,
    uniqueSelectors: ranked.length,
    overallReliabilityPct,
    fragileCount: ranked.filter((r) => r.tier === 'FRAGILE').length,
    watchCount: ranked.filter((r) => r.tier === 'WATCH').length,
    rockSolidCount: ranked.filter((r) => r.tier === 'ROCK_SOLID').length,
    strategyCounts,
    pageSummaries,
    lowestConfidence: byRisk.slice(0, 15),
    topReliable: byReliability.slice(0, 15)
  };
}

/**
 * Find matching historical counter-examples or wins for a failing spec/test.
 */
function findSimilarExperiences({ spec, errorFingerprint, title }, options = {}) {
  const storePath = options.storePath || EXPERIENCE_STORE_PATH;
  const normSpec = normalizeSpecPath(spec);
  const rows = readJsonl(storePath);

  const matchingCounterExamples = [];
  const matchingWins = [];

  for (const r of rows) {
    const sameFp = errorFingerprint && r.errorFingerprint === errorFingerprint;
    const sameSpec = normSpec && r.spec === normSpec;
    const sameTitle = title && r.title === title;

    if (r.kind === 'counter_example' && (sameFp || (sameSpec && sameTitle))) {
      matchingCounterExamples.push(r);
    } else if (r.kind === 'win' && sameSpec) {
      matchingWins.push(r);
    }
  }

  return {
    counterExamples: matchingCounterExamples.slice(-5),
    wins: matchingWins.slice(-5)
  };
}

/**
 * Ingest a Monocart `test-summary.json` report + baseline Page Object locators from `.context/code-corpus.json`.
 */
function syncFromReportAndCorpus(options = {}) {
  const reportPath = options.reportPath || DEFAULT_REPORT_PATH;
  const storePath = options.storePath || EXPERIENCE_STORE_PATH;
  const banditPath = options.banditPath || SELECTOR_BANDIT_PATH;
  let expAdded = 0;
  let banditAdded = 0;

  // 1. Ingest latest Monocart summary if present
  if (fs.existsSync(reportPath)) {
    try {
      const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      const runKey = report.generatedAt || 'report_latest';

      for (const p of report.passedTests || []) {
        const res = recordExperience(
          {
            spec: p.spec,
            title: p.title,
            suite: p.suite,
            tags: p.tags,
            outcome: 'passed',
            retries: 0,
            durationMs: p.durationMs,
            runKey,
            timestamp: report.generatedAt,
            source: 'monocart-summary'
          },
          { storePath }
        );
        if (res.written) expAdded++;
      }

      for (const f of [...(report.failures || []), ...(report.flakyTests || [])]) {
        const isFlaky = f.status === 'flaky' || (report.flakyTests || []).includes(f);
        const errorText = [f.reason, ...(f.stackTrace || [])].filter(Boolean).join('\n');
        const locators = extractLocatorsFromText(
          `${errorText}\n${(f.failedSteps || []).map((s) => s.title).join('\n')}`
        );
        const res = recordExperience(
          {
            spec: f.spec,
            title: f.title,
            suite: f.suite,
            tags: f.tags,
            outcome: isFlaky ? 'passed' : 'failed',
            retries: Math.max(isFlaky ? 1 : 0, Number(f.retries || 0)),
            durationMs: f.durationMs,
            category: f.category,
            errorText,
            locators,
            runKey,
            timestamp: report.generatedAt,
            source: 'monocart-summary'
          },
          { storePath }
        );
        if (res.written) expAdded++;

        const pageGuess = normalizeSpecPath(f.spec).split('/').pop().replace(/\.spec\.ts$/, '');
        for (const loc of locators) {
          const b = recordSelectorObservation(
            {
              page: pageGuess,
              spec: f.spec,
              selector: loc,
              outcome: isFlaky ? 'retry' : 'failure',
              durationMs: f.durationMs,
              runKey,
              timestamp: report.generatedAt,
              source: 'monocart-summary'
            },
            { banditPath }
          );
          if (b.written) banditAdded++;
        }
      }
    } catch {
      // ignore invalid report
    }
  }

  // 2. Seed baseline semantic locators from Code AST Corpus (idempotent content-addressed IDs)
  if (fs.existsSync(CODE_CORPUS_PATH)) {
    try {
      const corpus = JSON.parse(fs.readFileSync(CODE_CORPUS_PATH, 'utf8'));
      const poChunks = (corpus.chunks || []).filter(
        (c) => (c.kind === 'class' || c.kind === 'method') && String(c.file || '').startsWith('pages/')
      );
      for (const chunk of poChunks) {
        const pageName = chunk.kind === 'class' ? chunk.name : chunk.parent || path.basename(chunk.file, '.ts');
        const locators = Array.isArray(chunk.locatorsDefined)
          ? chunk.locatorsDefined
          : Array.isArray(chunk.locators)
            ? chunk.locators
            : [];
        for (const loc of locators.slice(0, 15)) {
          const cleaned = String(loc).replace(/^(?:this\.)?page\./, '').trim();
          if (!cleaned || cleaned.length > 140) continue;
          const b = recordSelectorObservation(
            {
              page: pageName,
              selector: cleaned,
              outcome: 'success',
              durationMs: 0,
              runKey: 'corpus_baseline_v1',
              source: 'code-corpus-baseline'
            },
            { banditPath }
          );
          if (b.written) banditAdded++;
        }
      }
    } catch {
      // ignore corpus read failure
    }
  }

  return { expAdded, banditAdded };
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'summary';
  const asJson = args.includes('--json');

  if (cmd === 'sync') {
    const repIdx = args.indexOf('--report');
    const reportPath = repIdx !== -1 ? path.resolve(REPO_ROOT, args[repIdx + 1]) : DEFAULT_REPORT_PATH;
    const res = syncFromReportAndCorpus({ reportPath });
    const exp = summarizeExperienceStore();
    const bandit = summarizeSelectorBandit();
    if (asJson) {
      console.log(JSON.stringify({ synced: res, experience: exp, selectorBandit: bandit }, null, 2));
    } else {
      console.log(
        `✅ Experience & Bandit Sync complete: +${res.expAdded} experiences (${exp.wins} wins, ${exp.counterExamples} counter-examples) | +${res.banditAdded} selector obs (${bandit.uniqueSelectors} unique selectors, ${bandit.overallReliabilityPct}% avg reliability)`
      );
    }
    return;
  }

  if (cmd === 'bandit') {
    const pageIdx = args.indexOf('--page');
    const page = pageIdx !== -1 ? args[pageIdx + 1] : null;
    const summary = summarizeSelectorBandit({ page });
    if (asJson) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log('\n🎯 Phase 8.2 — Selector Bandit Confidence Rankings');
      console.log(
        `   Unique Selectors: ${summary.uniqueSelectors} | Avg Reliability: ${summary.overallReliabilityPct}% | Fragile: ${summary.fragileCount} | Watch: ${summary.watchCount} | Rock Solid: ${summary.rockSolidCount}`
      );
      for (const s of summary.lowestConfidence.slice(0, 10)) {
        console.log(`   • [${s.tier}] ${s.page} :: ${s.selector} → ${s.reliabilityPct}% (pulls=${s.pulls}, fail=${s.failures})`);
      }
    }
    return;
  }

  const summary = summarizeExperienceStore();
  if (asJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('\n📚 Phase 8.2 — Auto-Captured Experience Store');
    console.log(
      `   Total: ${summary.totalRecords} | Wins: ${summary.wins} | Counter-Examples: ${summary.counterExamples} | Win Rate: ${summary.winRatePct}% | Quarantine Candidates: ${summary.quarantineCandidates}`
    );
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  EXPERIENCE_STORE_PATH,
  SELECTOR_BANDIT_PATH,
  contentAddress,
  normalizeSpecPath,
  extractLocatorsFromText,
  classifyLocatorStrategy,
  recordExperience,
  recordSelectorObservation,
  summarizeExperienceStore,
  summarizeSelectorBandit,
  findSimilarExperiences,
  syncFromReportAndCorpus
};
