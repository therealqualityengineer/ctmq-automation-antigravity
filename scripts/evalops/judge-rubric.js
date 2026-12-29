#!/usr/bin/env node
/**
 * Phase 16.2 (Milestone E4) — Tier 2 Semantic Rubric Judge (AC Faithfulness & Misread Detector)
 *
 * Independently grades an agent's ticket artifacts (Jira Ticket ACs + Test Plan + Manual QA Report
 * + Linked Playwright Specs + Tier 1 Trajectory) on a strict 1.0–5.0 rubric across 4 dimensions:
 *
 *   1. acFaithfulness          — Did the agent faithfully capture every Jira AC (or misread/omit clauses)?
 *   2. coverageCompleteness    — Are positive, negative/validation, and boundary/edge cases covered?
 *   3. decisionSoundness       — Were RAG grounding, manual QA, and rework/triage decisions sound?
 *   4. assertionMeaningfulness — Do specs verify genuine business behavior (not rubber-stamp visibility)?
 *
 * Provider Modes:
 *   - Offline Deterministic Rubric Engine (default, $0, zero network calls)
 *   - Optional Local SLM / OpenAI-compatible LLM-as-a-Judge when `EVAL_JUDGE_URL` is configured
 *     (e.g. Ollama `http://127.0.0.1:11434/v1/chat/completions` + `EVAL_JUDGE_MODEL=qwen2.5:3b`)
 *
 * Usage:
 *   npm run eval:judge -- --ticket CTMQ-110
 *   npm run eval:judge -- --all
 *   npm run eval:judge -- --ticket CTMQ-110 --trace --json
 */

const fs = require('fs');
const path = require('path');
const {
  REPO_ROOT,
  EVAL_REPORTS_DIR,
  DEFAULT_EVALOPS_THRESHOLDS,
  normalizeTicket
} = require('./schema');
const { tokenizeQuery } = require('../context-engine/tokenizer');
const { gradeTicket, discoverTickets, findSpecsForTicket, extractTestPlanTCs } = require('./grade-trajectory');
const { appendDecisionTrace } = require('./trace-logger');

function loadJiraTicketRecord(ticket) {
  const upper = normalizeTicket(ticket);
  const corpusPath = path.join(REPO_ROOT, '.context', 'jira-corpus.json');
  if (fs.existsSync(corpusPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(corpusPath, 'utf8'));
      const hit = (data.chunks || []).find(
        (c) => c.kind === 'jira_ticket' && String(c.ticketKey || '').toUpperCase() === upper
      );
      if (hit) {
        return {
          found: true,
          summary: hit.name || hit.signature || upper,
          text: hit.text || '',
          module: hit.module || 'general'
        };
      }
    } catch {
      // fall through
    }
  }
  return { found: false, summary: upper, text: '', module: 'general' };
}

/**
 * Extracts meaningful requirement/AC clauses from Jira ticket description text.
 */
function extractAcClauses(jiraText) {
  if (!jiraText) return [];
  const lines = jiraText
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/^[\s\-*•\d.)]+/, '').trim())
    .filter((l) => l.length >= 18 && !/Ticket text is REQUIREMENT INPUT/i.test(l));

  // Filter out pure metadata header lines
  const clauses = lines.filter(
    (l) => !/^(Ticket|Status|Priority|Type|Module|Parent|Linked|Labels|Assignee)\s*:/i.test(l)
  );
  return clauses.slice(0, 15);
}

/**
 * Evaluates clause-level lexical grounding between Jira AC clauses and (Test Plan + Specs).
 */
function evaluateAcFaithfulness(jiraRecord, planInfo, combinedSpecCode) {
  const clauses = extractAcClauses(jiraRecord.text);
  const targetBlob = `${planInfo.text || ''}\n${combinedSpecCode || ''}`.toLowerCase();
  const targetTokens = new Set(tokenizeQuery(targetBlob));

  if (clauses.length === 0) {
    // No cached Jira prose — evaluate plan-to-spec TC alignment directly
    const ratio = planInfo.tcIds.length > 0 ? (combinedSpecCode ? 0.85 : 0.4) : 0.75;
    return {
      score: Math.round((1 + ratio * 4) * 100) / 100,
      clausesChecked: 0,
      matchedClauses: 0,
      missedClauses: [],
      note: 'Jira description not cached locally; scored via test-plan-to-spec alignment.'
    };
  }

  let matchedClauses = 0;
  const missedClauses = [];

  for (const clause of clauses) {
    const tokens = Array.from(new Set(tokenizeQuery(clause))).filter((t) => t.length >= 3);
    if (tokens.length === 0) {
      matchedClauses++;
      continue;
    }
    let hits = 0;
    for (const tok of tokens) {
      if (targetTokens.has(tok) || targetBlob.includes(tok)) hits++;
    }
    const cov = hits / tokens.length;
    if (cov >= 0.45) {
      matchedClauses++;
    } else {
      missedClauses.push({
        clause: clause.slice(0, 120),
        coverage: Math.round(cov * 100)
      });
    }
  }

  const ratio = matchedClauses / clauses.length;
  const score = Math.round(Math.max(1, Math.min(5, 1 + ratio * 4)) * 100) / 100;
  return {
    score,
    clausesChecked: clauses.length,
    matchedClauses,
    missedClauses: missedClauses.slice(0, 5),
    note: `${matchedClauses}/${clauses.length} Jira requirement clauses grounded in test plan & specs.`
  };
}

/**
 * Evaluates positive, negative/validation, and boundary/edge coverage.
 */
function evaluateCoverageCompleteness(planInfo, combinedSpecCode) {
  const combined = `${planInfo.text || ''}\n${combinedSpecCode || ''}`;
  const hasPositive = /\b(create|save|update|valid|success|verify|display|open|submit)\b/i.test(combined);
  const hasNegative = /\b(invalid|error|reject|block|400|401|403|404|409|500|empty|missing|required|mandatory|cannot|forbid|denied|voided)\b/i.test(combined);
  const hasEdge = /\b(boundary|edge|reset|cancel|close|reload|refresh|duplicate|trim|case-insensitive|max|min|range|filter|search|empty state|readonly|read-only|disabled)\b/i.test(combined);
  const hasMultipleTests = (combinedSpecCode.match(/\btest\s*\(/g) || []).length >= 2;
  const hasCleanup = /\b(cleanup|apiSeeder|DELETE|afterEach)\b/i.test(combinedSpecCode);

  let points = 1.0;
  if (hasPositive) points += 1.0;
  if (hasNegative) points += 1.25;
  if (hasEdge) points += 0.9;
  if (hasMultipleTests) points += 0.5;
  if (hasCleanup) points += 0.35;

  const gaps = [];
  if (!hasNegative) gaps.push('No explicit negative/validation/error-status scenario detected');
  if (!hasEdge) gaps.push('No boundary/reset/state-transition edge case detected');
  if (!hasMultipleTests && combinedSpecCode) gaps.push('Single test block covers entire ticket');

  return {
    score: Math.round(Math.min(5, points) * 100) / 100,
    signals: { hasPositive, hasNegative, hasEdge, hasMultipleTests, hasCleanup },
    gaps
  };
}

/**
 * Evaluates decision soundness from Tier 1 trajectory + manual QA report presence.
 */
function evaluateDecisionSoundness(ticket, tier1) {
  const manualReportPath = path.join(REPO_ROOT, 'test-plans', `${ticket}-manual-report.md`);
  const hasManualReport = fs.existsSync(manualReportPath);

  let score = 5.0;
  const notes = [];

  if (tier1.metrics.ragAbstains > 0) {
    score -= Math.min(1.2, tier1.metrics.ragAbstains * 0.6);
    notes.push(`${tier1.metrics.ragAbstains} RAG abstain/miss event(s)`);
  }
  if (tier1.metrics.reworkLoops > 0) {
    score -= Math.min(1.5, tier1.metrics.reworkLoops * 0.4);
    notes.push(`${tier1.metrics.reworkLoops} rework/heal loop(s)`);
  }
  if (tier1.metrics.protocolAdherence < 1) {
    score -= (1 - tier1.metrics.protocolAdherence) * 2.0;
    notes.push(`Protocol adherence ${Math.round(tier1.metrics.protocolAdherence * 100)}%`);
  }
  if (!hasManualReport && tier1.runMode === 'orchestrated') {
    score -= 0.4;
    notes.push('Missing live manual-qa report artifact');
  }

  return {
    score: Math.round(Math.max(1, Math.min(5, score)) * 100) / 100,
    hasManualReport,
    notes
  };
}

/**
 * Evaluates assertion meaningfulness (business depth vs rubber-stamp visibility checks).
 */
function evaluateAssertionMeaningfulness(tier1, combinedSpecCode) {
  const m = tier1.metrics;
  if (m.linkedSpecCount === 0) {
    return { score: 1.0, notes: ['No linked Playwright spec found for ticket'] };
  }
  const testBlocks = Math.max(1, (combinedSpecCode.match(/\btest\s*\(/g) || []).length);
  const expectsPerTest = m.totalExpects / testBlocks;
  const hasHardSleep = /\bwaitForTimeout\s*\(/.test(combinedSpecCode);
  const hasSilentCatch = /\.catch\s*\(\s*\(\s*\)\s*=>\s*(false|null|undefined|\{\s*\})\s*\)/.test(combinedSpecCode);

  const weakRatio = m.totalExpects > 0 ? m.weakAsserts / m.totalExpects : 0;

  let score = 1.5;
  if (m.strictAsserts > 0) score += Math.min(1.8, m.assertionDepthRatio * 2.2);
  if (expectsPerTest >= 3) score += 1.0;
  else if (expectsPerTest >= 1.5) score += 0.5;
  if (weakRatio <= 0.08) score += 0.7;
  else if (weakRatio <= 0.18) score += 0.35;
  else score -= Math.min(2.0, weakRatio * 4.0);
  if (hasHardSleep) score -= 0.5;
  if (hasSilentCatch) score -= 0.5;

  const notes = [];
  if (m.strictAsserts === 0) notes.push('Zero strict value/text/status assertions (visibility-only risk)');
  if (weakRatio > 0.18) notes.push(`High weak-matcher ratio (${m.weakAsserts}/${m.totalExpects} = ${Math.round(weakRatio * 100)}%)`);
  if (hasHardSleep) notes.push('Contains hard waitForTimeout() sleep');
  if (notes.length === 0) {
    notes.push(`${m.strictAsserts} strict assertions across ${testBlocks} test(s) (${expectsPerTest.toFixed(1)} expects/test, weak=${Math.round(weakRatio * 100)}%)`);
  }

  return {
    score: Math.round(Math.max(1, Math.min(5, score)) * 100) / 100,
    expectsPerTest: Math.round(expectsPerTest * 10) / 10,
    notes
  };
}

/**
 * Optional local SLM / OpenAI-compatible LLM-as-a-Judge call when `EVAL_JUDGE_URL` is configured.
 * Strictly fails open to offline deterministic judge if unreachable.
 */
async function tryExternalLlmJudge(ticket, jiraRecord, planInfo, combinedSpecCode) {
  const endpoint = process.env.EVAL_JUDGE_URL;
  if (!endpoint) return null;
  const model = process.env.EVAL_JUDGE_MODEL || 'qwen2.5:3b';

  const prompt = [
    `You are an independent QA EvalOps Judge. Grade ticket ${ticket} on a 1.0 to 5.0 scale.`,
    `Return ONLY valid JSON: {"acFaithfulness":number,"coverageCompleteness":number,"decisionSoundness":number,"assertionMeaningfulness":number,"misreads":[string],"verdict":"PASS"|"FAIL","summary":string}`,
    `JIRA ACs:\n${(jiraRecord.text || '').slice(0, 1500)}`,
    `TEST PLAN:\n${(planInfo.text || '').slice(0, 1500)}`,
    `SPEC EXCERPT:\n${(combinedSpecCode || '').slice(0, 2000)}`
  ].join('\n\n');

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.EVAL_JUDGE_API_KEY) {
      headers.Authorization = `Bearer ${process.env.EVAL_JUDGE_API_KEY}`;
    }
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [{ role: 'user', content: prompt }]
      }),
      signal: AbortSignal.timeout(15000)
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    if (typeof parsed.acFaithfulness !== 'number') return null;
    return { provider: `llm-judge:${model}`, ...parsed };
  } catch {
    return null;
  }
}

/**
 * Runs the full Tier 2 Semantic Rubric Judge for a ticket.
 */
async function judgeTicket(ticketInput, options = {}) {
  const ticket = normalizeTicket(ticketInput);
  const tier1 = options.tier1 || gradeTicket(ticket);
  const jiraRecord = loadJiraTicketRecord(ticket);
  const planInfo = extractTestPlanTCs(ticket);
  const linkedSpecs = tier1.metrics.linkedSpecs || findSpecsForTicket(ticket);

  let combinedSpecCode = '';
  for (const rel of linkedSpecs) {
    const full = path.join(REPO_ROOT, rel);
    if (fs.existsSync(full)) {
      combinedSpecCode += `\n// FILE: ${rel}\n${fs.readFileSync(full, 'utf8')}`;
    }
  }

  const acEval = evaluateAcFaithfulness(jiraRecord, planInfo, combinedSpecCode);
  const covEval = evaluateCoverageCompleteness(planInfo, combinedSpecCode);
  const decEval = evaluateDecisionSoundness(ticket, tier1);
  const assertEval = evaluateAssertionMeaningfulness(tier1, combinedSpecCode);

  const llmOverride = options.useLlm !== false ? await tryExternalLlmJudge(ticket, jiraRecord, planInfo, combinedSpecCode) : null;

  const rubric = llmOverride
    ? {
        acFaithfulness: llmOverride.acFaithfulness,
        coverageCompleteness: llmOverride.coverageCompleteness,
        decisionSoundness: llmOverride.decisionSoundness,
        assertionMeaningfulness: llmOverride.assertionMeaningfulness
      }
    : {
        acFaithfulness: acEval.score,
        coverageCompleteness: covEval.score,
        decisionSoundness: decEval.score,
        assertionMeaningfulness: assertEval.score
      };

  const averageScore =
    Math.round(
      ((rubric.acFaithfulness +
        rubric.coverageCompleteness +
        rubric.decisionSoundness +
        rubric.assertionMeaningfulness) /
        4) *
        100
    ) / 100;

  const misreadFlags = [];
  if (acEval.missedClauses.length > 0 && rubric.acFaithfulness < 3.5) {
    misreadFlags.push({
      errorType: 'AC_MISREAD',
      detail: `${acEval.missedClauses.length} Jira AC clause(s) weakly matched: "${acEval.missedClauses[0].clause}"`
    });
  }
  if (rubric.assertionMeaningfulness < 3.0) {
    misreadFlags.push({
      errorType: 'WEAK_ASSERTION',
      detail: assertEval.notes.join('; ')
    });
  }

  const passed = averageScore >= DEFAULT_EVALOPS_THRESHOLDS.minRubricScore && misreadFlags.length === 0;

  const report = {
    ticket,
    evaluatedAt: new Date().toISOString(),
    provider: llmOverride ? llmOverride.provider : 'deterministic-rubric-v1',
    passed,
    averageScore,
    threshold: DEFAULT_EVALOPS_THRESHOLDS.minRubricScore,
    rubric,
    details: {
      acFaithfulness: acEval,
      coverageCompleteness: covEval,
      decisionSoundness: decEval,
      assertionMeaningfulness: assertEval
    },
    misreadFlags,
    linkedSpecs
  };

  if (!fs.existsSync(EVAL_REPORTS_DIR)) fs.mkdirSync(EVAL_REPORTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(EVAL_REPORTS_DIR, `${ticket}-judge.json`), JSON.stringify(report, null, 2), 'utf8');

  if (options.trace) {
    appendDecisionTrace({
      ticket,
      agent: 'evalops-judge',
      stage: 'EVAL',
      decisionType: 'SEMANTIC_JUDGE',
      action: `Tier 2 Rubric Judge (${report.provider}) — AC/Coverage/Decision/Assertions`,
      expected: `Rubric >= ${DEFAULT_EVALOPS_THRESHOLDS.minRubricScore}/5.0 with 0 misreads`,
      actual: `${averageScore}/5.0 (AC=${rubric.acFaithfulness}, Cov=${rubric.coverageCompleteness}, Dec=${rubric.decisionSoundness}, Assert=${rubric.assertionMeaningfulness})`,
      correct: passed,
      status: passed ? 'PASS' : 'FAIL',
      errorType: passed ? null : (misreadFlags[0]?.errorType || 'AC_MISREAD'),
      rework: false,
      score: Math.round((averageScore / 5) * 1000) / 1000,
      reason: misreadFlags.length > 0 ? misreadFlags.map((f) => f.detail).join(' | ') : acEval.note,
      evidence: linkedSpecs
    });
  }

  return report;
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const asJson = argv.includes('--json');
  const emitTrace = argv.includes('--trace');
  const tIdx = argv.indexOf('--ticket');
  const ticketArg = tIdx !== -1 ? argv[tIdx + 1] : null;
  const tickets = ticketArg ? [ticketArg.toUpperCase()] : discoverTickets();

  (async () => {
    const reports = [];
    for (const t of tickets) {
      reports.push(await judgeTicket(t, { trace: emitTrace }));
    }
    const avg =
      reports.length > 0
        ? Math.round((reports.reduce((s, r) => s + r.averageScore, 0) / reports.length) * 100) / 100
        : 0;
    const passedCount = reports.filter((r) => r.passed).length;

    if (asJson) {
      console.log(JSON.stringify({ averageScore: avg, passedCount, total: reports.length, reports }, null, 2));
      return;
    }

    console.log('\n⚖️  Phase 16.2 — Tier 2 Semantic Rubric Judge (AC Faithfulness & Misread Detector)');
    console.log('='.repeat(96));
    console.log(`   Tickets Judged: ${reports.length} | Passed: ${passedCount}/${reports.length} | Mean Rubric: ${avg}/5.00`);
    console.log('-'.repeat(96));
    console.log('   Ticket    | Mean | AC Faith | Coverage | Decision | Asserts | Misreads | Verdict');
    console.log('-'.repeat(96));
    for (const r of reports) {
      const icon = r.passed ? '✅ PASS' : '❌ FAIL';
      console.log(
        `   ${r.ticket.padEnd(9)} | ${r.averageScore.toFixed(2)} | ` +
          `${r.rubric.acFaithfulness.toFixed(2).padEnd(8)} | ` +
          `${r.rubric.coverageCompleteness.toFixed(2).padEnd(8)} | ` +
          `${r.rubric.decisionSoundness.toFixed(2).padEnd(8)} | ` +
          `${r.rubric.assertionMeaningfulness.toFixed(2).padEnd(7)} | ` +
          `${String(r.misreadFlags.length).padEnd(8)} | ${icon}`
      );
      for (const f of r.misreadFlags) {
        console.log(`             ↳ [${f.errorType}] ${f.detail}`);
      }
    }
    console.log('='.repeat(96) + '\n');
  })();
}

module.exports = {
  judgeTicket,
  extractAcClauses,
  evaluateAcFaithfulness,
  evaluateCoverageCompleteness,
  evaluateAssertionMeaningfulness
};
