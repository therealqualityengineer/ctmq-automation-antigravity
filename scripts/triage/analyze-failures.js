#!/usr/bin/env node
/**
 * Phase 8.1 — Headless CI Failure Triage Analyzer (`scripts/triage/analyze-failures.js`)
 *
 * Deterministic, offline-capable CI failure triage script that ingests Monocart's
 * `reports/test-summary.json` and correlates failures/flakes with:
 *   - Self-Heal Governor budgets & quarantine thresholds (`heal-governor.js`)
 *   - Experience Store counter-examples & wins (`experience-store.js`)
 *   - Structural Knowledge Graph (`.context/graph-structural.json`)
 *   - Known DOM & timing gotchas (`context_docs/app_gotchas.md`)
 *
 * Outputs:
 *   - `reports/triage-report.json`
 *   - `reports/triage-report.md`
 *
 * CLI usage:
 *   node scripts/triage/analyze-failures.js [--input reports/test-summary.json] [--out-dir reports] [--json] [--fail-on-app-bug] [--no-write]
 */

const fs = require('fs');
const path = require('path');
const { SelfHealGovernor, fingerprintError } = require('./heal-governor');
const {
  normalizeSpecPath,
  extractLocatorsFromText,
  findSimilarExperiences,
  summarizeExperienceStore
} = require('./experience-store');

const REPO_ROOT = path.resolve(__dirname, '../../');
const DEFAULT_INPUT = path.join(REPO_ROOT, 'reports', 'test-summary.json');
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, 'reports');
const STRUCT_GRAPH_PATH = path.join(REPO_ROOT, '.context', 'graph-structural.json');
const GOTCHAS_PATH = path.join(REPO_ROOT, 'context_docs', 'app_gotchas.md');

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

/**
 * Load gotcha headings + keywords from `context_docs/app_gotchas.md`.
 */
function loadGotchas() {
  if (!fs.existsSync(GOTCHAS_PATH)) return [];
  const raw = fs.readFileSync(GOTCHAS_PATH, 'utf8');
  const sections = raw.split(/^##\s+/m).slice(1);
  return sections
    .map((sec) => {
      const firstLine = sec.split('\n')[0].trim();
      const m = firstLine.match(/^(\d+)\.\s+(.+)$/);
      if (!m || m[2].toLowerCase().includes('how to add')) return null;
      return {
        id: Number(m[1]),
        title: m[2].trim(),
        textLower: sec.toLowerCase()
      };
    })
    .filter(Boolean);
}

function matchGotchas(failure, gotchas) {
  const haystack = `${failure.spec} ${failure.title} ${failure.reason} ${(failure.failedSteps || [])
    .map((s) => s.title)
    .join(' ')}`.toLowerCase();
  const tokens = Array.from(
    new Set(
      haystack
        .split(/[^a-z0-9_-]+/)
        .filter((t) => t.length >= 4 && !['tests', 'spec', 'expect', 'timeout', 'error', 'failed', 'verify'].includes(t))
    )
  );

  const scored = [];
  for (const g of gotchas) {
    let hits = 0;
    for (const tok of tokens) {
      if (g.textLower.includes(tok)) hits++;
    }
    if (hits >= 3) {
      scored.push({ id: g.id, title: g.title, overlapScore: hits });
    }
  }
  return scored.sort((a, b) => b.overlapScore - a.overlapScore).slice(0, 3);
}

/**
 * Look up Page Objects imported by a spec (directly or via fixture) using `.context/graph-structural.json`.
 */
function resolveRelatedPageObjects(specRel, graph) {
  if (!graph || !Array.isArray(graph.edges)) return [];
  const normalized = normalizeSpecPath(specRel);
  const specNodeId = `spec:${normalized}`;
  const related = new Set();
  const fixtureNodes = new Set();

  for (const e of graph.edges) {
    if (e.from === specNodeId) {
      if (String(e.to || '').startsWith('page:') || String(e.to || '').startsWith('po:')) {
        related.add(e.to.replace(/^(?:page|po):/, ''));
      } else if (String(e.to || '').startsWith('fixture:')) {
        fixtureNodes.add(e.to);
      }
    }
  }

  // 2-hop: spec -> uses_fixture -> instantiates -> page
  for (const e of graph.edges) {
    if (fixtureNodes.has(e.from) && (String(e.to || '').startsWith('page:') || String(e.to || '').startsWith('po:'))) {
      related.add(e.to.replace(/^(?:page|po):/, ''));
    }
  }
  return Array.from(related);
}

/**
 * Deterministic failure classification into the 4 triage-agent buckets:
 *   ENV_INFRA | FLAKY_TEST | AUTOMATION_ISSUE | REAL_APP_BUG
 */
function classifyFailureEntry(entry, isFlaky) {
  const combined = `${entry.category || ''}\n${entry.reason || ''}\n${(entry.stackTrace || []).join('\n')}`;
  const lower = combined.toLowerCase();

  // 1. Environment / Infrastructure outage
  if (
    lower.includes('net::err_') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('502 bad gateway') ||
    lower.includes('503 service unavailable') ||
    lower.includes('504 gateway timeout') ||
    lower.includes('status 429') ||
    (lower.includes('page.goto') && lower.includes('timeout'))
  ) {
    return {
      classification: 'ENV_INFRA',
      confidence: 0.9,
      healEligible: false,
      recommendedAction: 'Run `npm run staging:check` to verify Render + Neon readiness and re-run spec.'
    };
  }

  // 2. Flaky test (passed on retry)
  if (isFlaky || entry.status === 'flaky') {
    return {
      classification: 'FLAKY_TEST',
      confidence: 0.88,
      healEligible: true,
      recommendedAction:
        'Replace race-prone waits with web-first assertions or response hydration awaits; monitor for quarantine.'
    };
  }

  // 3. Automation / Framework / Selector issues
  if (
    lower.includes('strict mode violation') ||
    lower.includes('waiting for locator') ||
    lower.includes('intercepts pointer events') ||
    lower.includes('element is not attached') ||
    lower.includes('target page, context or browser has been closed') ||
    lower.includes('cannot read properties of undefined') ||
    lower.includes('is not a function') ||
    lower.includes('cannot find module') ||
    (lower.includes('test timeout of') && !lower.includes('http 500'))
  ) {
    return {
      classification: 'AUTOMATION_ISSUE',
      confidence: 0.85,
      healEligible: true,
      recommendedAction:
        'Inspect locator / hydration wait in related Page Object via `triage-agent` under Self-Heal Governor limits.'
    };
  }

  // 4. Real Application Bug indicators (HTTP 500, explicit business assertion mismatch)
  if (
    /\bhttp\s*500\b/i.test(combined) ||
    lower.includes('internal server error') ||
    lower.includes('expected:') ||
    lower.includes('expected string:') ||
    lower.includes('expected pattern:') ||
    lower.includes('assertion mismatch') ||
    lower.includes('tohavetext') ||
    lower.includes('tohavevalue') ||
    lower.includes('tohaveurl') ||
    lower.includes('toequal')
  ) {
    return {
      classification: 'REAL_APP_BUG',
      confidence: 0.82,
      healEligible: false,
      recommendedAction:
        'Verify live against Render staging (never weaken assertions); escalate to user for Jira Bug creation.'
    };
  }

  return {
    classification: 'AUTOMATION_ISSUE',
    confidence: 0.65,
    healEligible: true,
    recommendedAction: 'Reproduce locally with `npx playwright test <spec>` and inspect trace/screenshot.'
  };
}

function analyzeSummaryReport(summary, options = {}) {
  const governor = options.governor || new SelfHealGovernor();
  const structGraph = readJsonSafe(STRUCT_GRAPH_PATH, null);
  const gotchas = loadGotchas();
  const expSummary = summarizeExperienceStore({ storePath: options.storePath });

  const failureMap = new Map(expSummary.flakeLeaderboard.map((f) => [f.testKey, f]));

  const rawFailures = Array.isArray(summary?.failures) ? summary.failures : [];
  const rawFlaky = Array.isArray(summary?.flakyTests) ? summary.flakyTests : [];

  const items = [];
  const processEntry = (entry, isFlaky) => {
    const spec = normalizeSpecPath(entry.spec);
    const errorText = [entry.reason, ...(entry.stackTrace || [])].filter(Boolean).join('\n');
    const fp = fingerprintError(errorText);
    const cls = classifyFailureEntry(entry, isFlaky);
    const locators = extractLocatorsFromText(
      `${errorText}\n${(entry.failedSteps || []).map((s) => s.title).join('\n')}`
    );
    const relatedPageObjects = resolveRelatedPageObjects(spec, structGraph);
    const relatedGotchas = matchGotchas(entry, gotchas);
    const history = findSimilarExperiences(
      { spec, errorFingerprint: fp, title: entry.title },
      { storePath: options.storePath }
    );

    const testKey = `${spec}::${entry.title}`;
    const histStat = failureMap.get(testKey);
    const totalFailures = (histStat?.failures || 0) + (isFlaky ? 0 : 1);
    const totalFlakes = (histStat?.flakes || 0) + (isFlaky ? 1 : 0);

    const quarantine = governor.evaluateQuarantine({
      testKey,
      spec,
      title: entry.title,
      failureCount: totalFailures,
      flakeCount: totalFlakes,
      reason: `${cls.classification}: ${String(entry.reason || '').slice(0, 120)}`
    });

    const budgetCheck = governor.canAttemptHeal({ classification: cls.classification });

    items.push({
      spec,
      title: entry.title,
      suite: entry.suite || '',
      tags: entry.tags || [],
      status: isFlaky ? 'flaky' : 'failed',
      retries: entry.retries || 0,
      durationMs: entry.durationMs || 0,
      monocartCategory: entry.category || 'Unknown',
      classification: cls.classification,
      confidence: cls.confidence,
      healEligible: cls.healEligible && budgetCheck.allowed && !quarantine.shouldQuarantine,
      governorBlockReasons: cls.healEligible && !budgetCheck.allowed ? budgetCheck.reasons : [],
      quarantineRecommended: quarantine.shouldQuarantine,
      historicalIncidents: quarantine.totalIncidents,
      errorFingerprint: fp,
      reason: String(entry.reason || '').slice(0, 300),
      locators,
      relatedPageObjects,
      relatedGotchas,
      similarCounterExamplesCount: history.counterExamples.length,
      priorCleanWinsCount: history.wins.length,
      recommendedAction: quarantine.shouldQuarantine
        ? `QUARANTINE RECOMMENDED (${quarantine.totalIncidents} >= ${governor.policy.quarantineThreshold} incidents). ${cls.recommendedAction}`
        : cls.recommendedAction
    });
  };

  for (const f of rawFailures) processEntry(f, false);
  for (const fl of rawFlaky) processEntry(fl, true);

  const byClassification = {
    AUTOMATION_ISSUE: items.filter((i) => i.classification === 'AUTOMATION_ISSUE').length,
    FLAKY_TEST: items.filter((i) => i.classification === 'FLAKY_TEST').length,
    REAL_APP_BUG: items.filter((i) => i.classification === 'REAL_APP_BUG').length,
    ENV_INFRA: items.filter((i) => i.classification === 'ENV_INFRA').length
  };

  return {
    generatedAt: new Date().toISOString(),
    sourceReport: {
      overallStatus: summary?.overallStatus || 'UNKNOWN',
      branch: summary?.branch || 'unknown',
      environment: summary?.environment || 'unknown',
      counts: summary?.counts || { total: 0, passed: 0, failed: 0, flaky: 0, skipped: 0 }
    },
    governorPolicy: governor.policy,
    totals: {
      analyzed: items.length,
      healEligible: items.filter((i) => i.healEligible).length,
      quarantineRecommended: items.filter((i) => i.quarantineRecommended).length,
      byClassification
    },
    items
  };
}

function renderMarkdownReport(triage) {
  const lines = [
    '# Headless CI Failure Triage Report',
    '',
    `- **Generated At:** ${triage.generatedAt}`,
    `- **Branch:** \`${triage.sourceReport.branch}\``,
    `- **Environment:** ${triage.sourceReport.environment}`,
    `- **Suite Status:** **${triage.sourceReport.overallStatus}** (${triage.sourceReport.counts.passed}/${triage.sourceReport.counts.total} passed, ${triage.sourceReport.counts.failed} failed, ${triage.sourceReport.counts.flaky} flaky)`,
    `- **Governor Policy:** maxHeals=${triage.governorPolicy.maxHealsPerRun} | maxHealMs=${triage.governorPolicy.maxHealMsPerRun}ms | noProgressLimit=${triage.governorPolicy.noProgressLimit} | quarantineThreshold=${triage.governorPolicy.quarantineThreshold}`,
    '',
    '## Classification Summary',
    '',
    '| Category | Count |',
    '| :--- | :---: |',
    `| AUTOMATION_ISSUE | ${triage.totals.byClassification.AUTOMATION_ISSUE} |`,
    `| FLAKY_TEST | ${triage.totals.byClassification.FLAKY_TEST} |`,
    `| REAL_APP_BUG | ${triage.totals.byClassification.REAL_APP_BUG} |`,
    `| ENV_INFRA | ${triage.totals.byClassification.ENV_INFRA} |`,
    `| **Heal Eligible** | **${triage.totals.healEligible}** |`,
    `| **Quarantine Recommended** | **${triage.totals.quarantineRecommended}** |`,
    ''
  ];

  if (triage.items.length === 0) {
    lines.push('✅ **Zero failures or flaky tests detected in this report.**');
    return lines.join('\n') + '\n';
  }

  lines.push('## Failure & Flake Diagnostics', '');
  triage.items.forEach((item, idx) => {
    lines.push(`### ${idx + 1}. [${item.classification}] ${item.title}`);
    lines.push(`- **Spec:** \`${item.spec}\``);
    lines.push(
      `- **Status:** ${item.status} | **Heal Eligible:** ${item.healEligible ? 'YES' : 'NO'} | **Quarantine:** ${
        item.quarantineRecommended ? `YES (${item.historicalIncidents} incidents)` : 'No'
      }`
    );
    lines.push(`- **Fingerprint:** \`${item.errorFingerprint}\``);
    if (item.relatedPageObjects.length > 0) {
      lines.push(`- **Linked Page Objects:** ${item.relatedPageObjects.map((p) => `\`${p}\``).join(', ')}`);
    }
    if (item.locators.length > 0) {
      lines.push(`- **Suspect Locators:** ${item.locators.map((l) => `\`${l}\``).join(', ')}`);
    }
    if (item.relatedGotchas.length > 0) {
      lines.push(
        `- **Matching Gotchas:** ${item.relatedGotchas.map((g) => `#${g.id} (${g.title})`).join('; ')}`
      );
    }
    lines.push(`- **Reason:** ${item.reason || 'N/A'}`);
    lines.push(`- **Recommended Action:** ${item.recommendedAction}`);
    lines.push('');
  });

  return lines.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const inIdx = args.indexOf('--input');
  const outIdx = args.indexOf('--out-dir');
  const inputPath = inIdx !== -1 ? path.resolve(REPO_ROOT, args[inIdx + 1]) : DEFAULT_INPUT;
  const outDir = outIdx !== -1 ? path.resolve(REPO_ROOT, args[outIdx + 1]) : DEFAULT_OUT_DIR;
  const asJson = args.includes('--json');
  const noWrite = args.includes('--no-write');
  const failOnAppBug = args.includes('--fail-on-app-bug');

  if (!fs.existsSync(inputPath)) {
    console.error(`❌ Test summary report not found at: ${inputPath}`);
    process.exit(1);
  }

  const summary = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const triage = analyzeSummaryReport(summary);
  const md = renderMarkdownReport(triage);

  if (!noWrite) {
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'triage-report.json'), JSON.stringify(triage, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(outDir, 'triage-report.md'), md, 'utf8');
  }

  if (asJson) {
    console.log(JSON.stringify(triage, null, 2));
  } else {
    console.log('\n🔬 Phase 8.1 — Headless CI Failure Triage');
    console.log(
      `   Analyzed: ${triage.totals.analyzed} | Automation: ${triage.totals.byClassification.AUTOMATION_ISSUE} | Flaky: ${triage.totals.byClassification.FLAKY_TEST} | App Bug: ${triage.totals.byClassification.REAL_APP_BUG} | Env: ${triage.totals.byClassification.ENV_INFRA}`
    );
    console.log(
      `   Heal Eligible: ${triage.totals.healEligible} | Quarantine Recommended: ${triage.totals.quarantineRecommended}`
    );
    if (!noWrite) {
      console.log(`   Saved: ${path.relative(REPO_ROOT, path.join(outDir, 'triage-report.json'))} & triage-report.md`);
    }
  }

  if (failOnAppBug && triage.totals.byClassification.REAL_APP_BUG > 0) {
    process.exit(2);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  classifyFailureEntry,
  analyzeSummaryReport,
  renderMarkdownReport
};
