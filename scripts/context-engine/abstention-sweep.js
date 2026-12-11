/**
 * Phase 7.1 — Calibrated ABSTAIN Gate Threshold Sweep
 *
 * Sweeps candidate ABSTAIN gate thresholds across the golden evaluation set
 * (in-domain queries + OOD traps) to measure the operating margin between:
 *   - False Abstain Rate (in-domain queries incorrectly blocked)
 *   - OOD Leak Rate (out-of-domain queries incorrectly allowed through)
 *   - Abstention Precision, Recall, and F1
 *
 * Usage:
 *   npm run rag:sweep:abstain
 *   node scripts/context-engine/abstention-sweep.js [--json]
 */

const { DEFAULT_ABSTAIN_THRESHOLDS, runHybridRagQuery, evaluateAbstainGate } = require('./rag-query');
const { loadGoldenSet } = require('./eval-retrieval');
const { tokenizeQuery } = require('./tokenizer');

const CANDIDATE_THRESHOLDS = [
  {
    name: 'current-calibrated',
    thresholds: DEFAULT_ABSTAIN_THRESHOLDS
  },
  {
    name: 'permissive',
    thresholds: {
      neural: { minCeLowLex: 0.01, maxLexForCeReject: 0.25, zeroLexCe: 0.15, zeroLexVec: 0.65, weakVec: 0.48, weakCe: 0.03 },
      vectorOnly: { zeroLexVec: 0.60, lowLex: 0.20, lowLexVec: 0.50 },
      fallback: { minLex: 0.15, minVec: 0.30 }
    }
  },
  {
    name: 'strict-balanced',
    thresholds: {
      neural: { minCeLowLex: 0.03, maxLexForCeReject: 0.40, zeroLexCe: 0.30, zeroLexVec: 0.74, weakVec: 0.56, weakCe: 0.06 },
      vectorOnly: { zeroLexVec: 0.70, lowLex: 0.32, lowLexVec: 0.60 },
      fallback: { minLex: 0.28, minVec: 0.45 }
    }
  },
  {
    name: 'conservative-high-precision',
    thresholds: {
      neural: { minCeLowLex: 0.05, maxLexForCeReject: 0.45, zeroLexCe: 0.35, zeroLexVec: 0.76, weakVec: 0.60, weakCe: 0.10 },
      vectorOnly: { zeroLexVec: 0.74, lowLex: 0.35, lowLexVec: 0.64 },
      fallback: { minLex: 0.35, minVec: 0.50 }
    }
  },
  {
    name: 'ultra-strict',
    thresholds: {
      neural: { minCeLowLex: 0.10, maxLexForCeReject: 0.50, zeroLexCe: 0.45, zeroLexVec: 0.80, weakVec: 0.65, weakCe: 0.15 },
      vectorOnly: { zeroLexVec: 0.78, lowLex: 0.40, lowLexVec: 0.68 },
      fallback: { minLex: 0.45, minVec: 0.60 }
    }
  }
];

async function runAbstentionSweep() {
  const golden = loadGoldenSet();

  // Execute retrieval ONCE per golden query and replay ABSTAIN threshold presets instantaneously
  const cachedPackets = [];
  for (const q of golden.queries) {
    const packet = await runHybridRagQuery({
      scope: q.scope,
      ticket: q.ticket || null,
      query: q.query,
      limit: 10
    });
    cachedPackets.push({
      goldenQuery: q,
      packet,
      queryTokens: tokenizeQuery(q.query)
    });
  }

  const rows = [];
  for (const preset of CANDIDATE_THRESHOLDS) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let tn = 0;
    const errors = [];

    for (const item of cachedPackets) {
      const gate = evaluateAbstainGate({
        query: item.goldenQuery.query,
        results: item.packet.results,
        queryTokens: item.queryTokens,
        hasAnchorMatch: item.packet.grounding.hasAnchorMatch,
        vectorProvider: item.packet.providers.vector,
        rerankerProvider: item.packet.providers.reranker,
        noRerank: false,
        abstainThresholds: preset.thresholds
      });

      if (item.goldenQuery.expectAbstain) {
        if (gate.abstain) tp++;
        else {
          fn++;
          errors.push(`OOD-LEAK:${item.goldenQuery.id}`);
        }
      } else {
        if (gate.abstain) {
          fp++;
          errors.push(`FALSE-ABSTAIN:${item.goldenQuery.id}`);
        } else tn++;
      }
    }

    const precision = tp + fp > 0 ? tp / (tp + fp) : 1.0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 1.0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    rows.push({
      name: preset.name,
      tp,
      fp,
      fn,
      tn,
      precision: Math.round(precision * 10000) / 10000,
      recall: Math.round(recall * 10000) / 10000,
      f1: Math.round(f1 * 10000) / 10000,
      errors
    });
  }

  rows.sort((a, b) => b.f1 - a.f1 || a.fn - b.fn || a.fp - b.fp);

  // Compute observed signal separation between in-domain and OOD queries
  const inDom = cachedPackets.filter(p => !p.goldenQuery.expectAbstain);
  const ood = cachedPackets.filter(p => p.goldenQuery.expectAbstain);
  const separation = {
    inDomainMinVec: Math.min(...inDom.map(p => p.packet.grounding.topVectorSim)),
    oodMaxVec: Math.max(...ood.map(p => p.packet.grounding.topVectorSim)),
    inDomainMinCe: Math.min(...inDom.map(p => p.packet.grounding.topRerankProb)),
    oodMaxCe: Math.max(...ood.map(p => p.packet.grounding.topRerankProb)),
    inDomainMinLex: Math.min(...inDom.map(p => p.packet.grounding.lexicalCoverage)),
    oodMaxLex: Math.max(...ood.map(p => p.packet.grounding.lexicalCoverage))
  };

  return { rows, separation, totalQueries: cachedPackets.length };
}

async function main() {
  const json = process.argv.includes('--json');
  const out = await runAbstentionSweep();

  if (json) {
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  console.log('\n🛡️  Phase 7.1 — Calibrated ABSTAIN Threshold Sweep');
  console.log('='.repeat(94));
  console.log(
    `   Signal Separation (${out.totalQueries} queries): ` +
    `vec[inDom>=${out.separation.inDomainMinVec}, ood<=${out.separation.oodMaxVec}] | ` +
    `ce[inDom>=${out.separation.inDomainMinCe}, ood<=${out.separation.oodMaxCe}] | ` +
    `lex[inDom>=${out.separation.inDomainMinLex}, ood<=${out.separation.oodMaxLex}]`
  );
  console.log('-'.repeat(94));
  console.log(
    'Preset'.padEnd(28) +
    'Precision'.padEnd(11) +
    'Recall'.padEnd(10) +
    'F1'.padEnd(10) +
    'FalseAbs'.padEnd(10) +
    'OODLeaks'.padEnd(10) +
    'Notes'
  );
  console.log('-'.repeat(94));

  for (const r of out.rows) {
    console.log(
      r.name.padEnd(28) +
      `${(r.precision * 100).toFixed(1)}%`.padEnd(11) +
      `${(r.recall * 100).toFixed(1)}%`.padEnd(10) +
      `${(r.f1 * 100).toFixed(1)}%`.padEnd(10) +
      String(r.fp).padEnd(10) +
      String(r.fn).padEnd(10) +
      (r.errors.length === 0 ? '✅ Zero errors' : r.errors.join(', '))
    );
  }
  console.log('='.repeat(94) + '\n');
}

if (require.main === module) {
  main().catch(err => {
    console.error('❌ Abstention sweep failed:', err);
    process.exit(1);
  });
}

module.exports = { CANDIDATE_THRESHOLDS, runAbstentionSweep };
