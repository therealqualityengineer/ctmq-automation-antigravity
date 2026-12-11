/**
 * Phase 7.1 — RRF Tier Weight Sweep with Lexical Grounding Guard
 *
 * Benchmarks candidate Reciprocal Rank Fusion tier weight profiles
 * `(anchor, bm25, vector, graph)` against the golden evaluation set.
 * Any candidate that violates the Lexical Grounding Guard (e.g., drops lexical
 * grounding below floor, leaks OOD traps, or leaks code into planning scope)
 * is mechanically REJECTED even if raw vector recall looks slightly higher.
 *
 * Usage:
 *   npm run rag:sweep:weights
 *   node scripts/context-engine/weight-sweep.js [--no-rerank] [--json]
 */

const { TIER_WEIGHTS } = require('./rag-query');
const { loadGoldenSet, evaluateGoldenSet } = require('./eval-retrieval');

const CANDIDATE_PROFILES = [
  { name: 'current-default', weights: { ...TIER_WEIGHTS } },
  { name: 'lexical-heavy', weights: { anchor: 1.8, bm25: 1.4, vector: 0.8, graph: 0.6 } },
  { name: 'vector-heavy', weights: { anchor: 1.2, bm25: 0.7, vector: 1.5, graph: 0.7 } },
  { name: 'graph-boosted', weights: { anchor: 1.5, bm25: 1.0, vector: 1.0, graph: 1.2 } },
  { name: 'balanced-anchor', weights: { anchor: 2.0, bm25: 1.1, vector: 1.0, graph: 0.8 } },
  { name: 'bm25-only-ablation', weights: { anchor: 1.0, bm25: 1.0, vector: 0.0, graph: 0.0 } }
];

function compositeScore(metrics) {
  // Weighted harmonic quality blend prioritizing nDCG@8, Recall@8, MRR, and Lexical Grounding
  return (
    0.40 * metrics.ndcgAt8 +
    0.30 * metrics.recallAt8 +
    0.20 * metrics.mrr +
    0.10 * metrics.meanLexicalGrounding
  );
}

async function runWeightSweep(options = {}) {
  const golden = loadGoldenSet();
  const rows = [];

  for (const prof of CANDIDATE_PROFILES) {
    const out = await evaluateGoldenSet({
      golden,
      tierWeights: prof.weights,
      noRerank: Boolean(options.noRerank)
    });
    const m = out.summary.metrics;
    const score = Math.round(compositeScore(m) * 10000) / 10000;
    rows.push({
      name: prof.name,
      weights: prof.weights,
      guardPassed: out.guard.passed,
      guardFailures: out.guard.failures.map(f => f.name),
      composite: score,
      recallAt8: m.recallAt8,
      ndcgAt8: m.ndcgAt8,
      mrr: m.mrr,
      lexGround: m.meanLexicalGrounding,
      abstainF1: m.abstentionF1,
      elapsedMs: out.summary.elapsedMs
    });
  }

  // Sort guard-passing profiles first by composite score descending
  rows.sort((a, b) => {
    if (a.guardPassed !== b.guardPassed) return a.guardPassed ? -1 : 1;
    return b.composite - a.composite;
  });

  const winner = rows.find(r => r.guardPassed) || null;
  const baseline = rows.find(r => r.name === 'current-default');
  return { baseline, winner, rows };
}

async function main() {
  const argv = process.argv.slice(2);
  const json = argv.includes('--json');
  const noRerank = argv.includes('--no-rerank');

  const result = await runWeightSweep({ noRerank });

  if (json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log('\n🎛️  Phase 7.1 — RRF Tier Weight Sweep (Lexical Grounding Guard Enforced)');
  console.log('='.repeat(98));
  console.log(
    'Profile'.padEnd(20) +
    'Weights (A/B/V/G)'.padEnd(20) +
    'Recall@8'.padEnd(10) +
    'nDCG@8'.padEnd(10) +
    'MRR'.padEnd(9) +
    'LexGrd'.padEnd(9) +
    'Score'.padEnd(9) +
    'Guard'
  );
  console.log('-'.repeat(98));

  for (const r of result.rows) {
    const w = `${r.weights.anchor}/${r.weights.bm25}/${r.weights.vector}/${r.weights.graph}`;
    const guardLabel = r.guardPassed ? '✅ PASS' : `❌ REJECT (${r.guardFailures.join(', ')})`;
    console.log(
      r.name.padEnd(20) +
      w.padEnd(20) +
      `${(r.recallAt8 * 100).toFixed(1)}%`.padEnd(10) +
      `${(r.ndcgAt8 * 100).toFixed(1)}%`.padEnd(10) +
      `${(r.mrr * 100).toFixed(1)}%`.padEnd(9) +
      `${(r.lexGround * 100).toFixed(1)}%`.padEnd(9) +
      r.composite.toFixed(4).padEnd(9) +
      guardLabel
    );
  }

  console.log('='.repeat(98));
  if (result.winner) {
    const delta = result.baseline ? (result.winner.composite - result.baseline.composite).toFixed(4) : '0.0000';
    console.log(
      `🏆 Best Guard-Approved Profile: "${result.winner.name}" ` +
      `(score=${result.winner.composite.toFixed(4)}, delta vs default=${delta >= 0 ? '+' : ''}${delta})\n`
    );
  } else {
    console.error('❌ No weight profile satisfied the Lexical Grounding Guard!\n');
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error('❌ Weight sweep failed:', err);
    process.exit(1);
  });
}

module.exports = { CANDIDATE_PROFILES, runWeightSweep };
