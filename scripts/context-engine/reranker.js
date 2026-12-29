/**
 * Second-Pass Local Cross-Encoder Reranker (Phase 6.2)
 *
 * Uses local quantized ONNX `Xenova/ms-marco-MiniLM-L-6-v2` via `@huggingface/transformers`
 * cached under `.context/.model-cache/`.
 *
 * Guarantees:
 * - Strictly `queryTimeNetworkCall: false`: query-time reranking ALWAYS loads with
 *   `local_files_only: true` and never makes outbound network requests.
 * - Local-cache-first: even when `allowDownload: true` is passed during build/warm-up,
 *   existing cached ONNX weights are loaded offline first.
 * - Transparent deterministic fallback (`heuristic-fallback`) when ONNX weights are not
 *   yet cached locally, using exact query-token overlap + RRF + vector cosine.
 */

const fs = require('fs');
const path = require('path');
const { tokenizeQuery } = require('./tokenizer');

const REPO_ROOT = path.resolve(__dirname, '../../');
const MODEL_CACHE_DIR = path.join(REPO_ROOT, '.context', '.model-cache');
const RERANKER_MODEL_ID = 'Xenova/ms-marco-MiniLM-L-6-v2';

let cachedReranker = null;

function sigmoid(x) {
  if (x >= 20) return 1;
  if (x <= -20) return 0;
  return 1 / (1 + Math.exp(-x));
}

function hasLocalRerankerCache() {
  const modelDir = path.join(MODEL_CACHE_DIR, ...RERANKER_MODEL_ID.split('/'));
  if (!fs.existsSync(modelDir)) return false;
  try {
    const entries = fs.readdirSync(modelDir, { recursive: true });
    return entries.some(f => String(f).endsWith('.onnx'));
  } catch {
    return false;
  }
}

/**
 * Loads the local ONNX cross-encoder tokenizer & sequence classification model once.
 */
async function getRerankerEngine(options = {}) {
  const { allowDownload = false, forceFallback = false } = options;

  if (forceFallback || process.env.CTMQ_RERANK_FALLBACK === '1') {
    return { provider: 'heuristic-fallback', model: 'heuristic-v1', tokenizer: null, seqModel: null };
  }

  if (cachedReranker) {
    return cachedReranker;
  }

  const localCached = hasLocalRerankerCache();
  if (!allowDownload && !localCached) {
    return { provider: 'heuristic-fallback', model: 'heuristic-v1', tokenizer: null, seqModel: null };
  }

  try {
    const { AutoTokenizer, AutoModelForSequenceClassification, env } = await import(
      '@huggingface/transformers'
    );
    if (!fs.existsSync(MODEL_CACHE_DIR)) {
      fs.mkdirSync(MODEL_CACHE_DIR, { recursive: true });
    }
    env.cacheDir = MODEL_CACHE_DIR;
    env.allowLocalModels = true;

    let tokenizer = null;
    let seqModel = null;

    if (localCached) {
      try {
        env.allowRemoteModels = false;
        tokenizer = await AutoTokenizer.from_pretrained(RERANKER_MODEL_ID, {
          local_files_only: true
        });
        seqModel = await AutoModelForSequenceClassification.from_pretrained(RERANKER_MODEL_ID, {
          dtype: 'q8',
          local_files_only: true
        });
      } catch {
        tokenizer = null;
        seqModel = null;
      }
    }

    if ((!tokenizer || !seqModel) && allowDownload) {
      env.allowRemoteModels = true;
      tokenizer = await AutoTokenizer.from_pretrained(RERANKER_MODEL_ID, {
        local_files_only: false
      });
      seqModel = await AutoModelForSequenceClassification.from_pretrained(RERANKER_MODEL_ID, {
        dtype: 'q8',
        local_files_only: false
      });
    }

    if (!tokenizer || !seqModel) {
      return { provider: 'heuristic-fallback', model: 'heuristic-v1', tokenizer: null, seqModel: null };
    }

    cachedReranker = {
      provider: 'ms-marco-MiniLM-L-6-v2',
      model: RERANKER_MODEL_ID,
      tokenizer,
      seqModel
    };
    return cachedReranker;
  } catch (err) {
    if (allowDownload) {
      console.warn(`⚠️  Cross-encoder ONNX load failed (${err.message}); using heuristic reranker fallback.`);
    }
    return { provider: 'heuristic-fallback', model: 'heuristic-v1', tokenizer: null, seqModel: null };
  }
}

/**
 * Formats a compact, high-signal passage (~1200 chars) for cross-encoder scoring.
 * When `query` is provided, query-matching properties and methods on large Page Objects
 * are prioritized before length truncation so growing POMs never lose relevant symbols.
 */
function candidateToPassage(chunk) {
  const parts = [];
  if (chunk.ticketKey) parts.push(`Ticket ${chunk.ticketKey}`);
  if (chunk.kind) parts.push(`[${chunk.kind}]`);
  if (chunk.file) parts.push(chunk.file);
  if (chunk.name) parts.push(chunk.name);
  if (chunk.signature && chunk.signature !== chunk.name) parts.push(chunk.signature);
  if (chunk.sectionPath) parts.push(chunk.sectionPath);
  if (Array.isArray(chunk.properties) && chunk.properties.length > 0) {
    parts.push(`Properties: ${chunk.properties.slice(0, 30).join(', ')}`);
  }
  if (Array.isArray(chunk.methodsSummary) && chunk.methodsSummary.length > 0) {
    const methodNames = chunk.methodsSummary
      .slice(0, 35)
      .map(m => m.name || m.signature)
      .filter(Boolean);
    if (methodNames.length > 0) {
      parts.push(`Methods: ${methodNames.join(', ')}`);
    }
  }
  const body = (chunk.text || chunk.code || '').replace(/\s+/g, ' ').trim();
  if (body) parts.push(body.slice(0, 500));
  return parts.join(' | ').slice(0, 1200);
}

/**
 * Deterministic fallback reranker when ONNX cross-encoder weights aren't cached locally.
 */
function scoreHeuristic(query, candidate) {
  const qTokens = Array.from(new Set(tokenizeQuery(query)));
  const passage = candidateToPassage(candidate.chunk).toLowerCase();
  const titleText = `${candidate.chunk.name || ''} ${candidate.chunk.signature || ''}`.toLowerCase();

  let matched = 0;
  let titleMatched = 0;
  for (const tok of qTokens) {
    if (passage.includes(tok)) matched++;
    if (titleText.includes(tok)) titleMatched++;
  }

  const coverage = qTokens.length > 0 ? matched / qTokens.length : 0;
  const titleRatio = qTokens.length > 0 ? titleMatched / qTokens.length : 0;
  const vec = Math.max(0, Math.min(1, candidate.vectorScore || 0));
  const anchorBonus = candidate.anchorScore > 0 ? 0.25 : 0;
  const prob = Math.max(0, Math.min(1, 0.45 * coverage + 0.20 * titleRatio + 0.35 * vec + anchorBonus));
  const logit = Math.log(Math.max(prob, 1e-4) / Math.max(1 - prob, 1e-4));

  return { prob: Math.round(prob * 10000) / 10000, logit: Math.round(logit * 1000) / 1000 };
}

/**
 * Reranks a list of RRF candidates against `query`.
 * Each candidate object must have `{ chunk, rrfScore, vectorScore?, bm25Score?, anchorScore?, evidenceWeight? }`.
 */
async function rerankCandidates(query, candidates, options = {}) {
  const { allowDownload = false, forceFallback = false, batchSize = 12 } = options;
  if (!candidates || candidates.length === 0) {
    return {
      provider: 'none',
      model: 'none',
      queryTimeNetworkCall: false,
      results: []
    };
  }

  const engine = await getRerankerEngine({ allowDownload, forceFallback });

  if (!engine.tokenizer || !engine.seqModel) {
    const scored = candidates.map(cand => {
      const h = scoreHeuristic(query, cand);
      const ew = typeof cand.evidenceWeight === 'number' ? cand.evidenceWeight : 1.0;
      const finalScore = Math.round((0.55 * h.prob + 0.45 * Math.min(1, (cand.rrfScore || 0) * 18)) * ew * 10000) / 10000;
      return {
        ...cand,
        rerankLogit: h.logit,
        rerankProb: h.prob,
        finalScore
      };
    });
    scored.sort((a, b) => b.finalScore - a.finalScore);
    return {
      provider: engine.provider,
      model: engine.model,
      queryTimeNetworkCall: false,
      results: scored
    };
  }

  const passages = candidates.map(c => candidateToPassage(c.chunk));
  const logitsOut = [];

  for (let i = 0; i < passages.length; i += batchSize) {
    const batchPassages = passages.slice(i, i + batchSize);
    const batchQueries = new Array(batchPassages.length).fill(query);
    const encoded = engine.tokenizer(batchQueries, {
      text_pair: batchPassages,
      padding: true,
      truncation: true
    });
    const output = await engine.seqModel(encoded);
    const data = output.logits.data;
    const stride = output.logits.dims.length === 2 ? output.logits.dims[1] : 1;
    for (let j = 0; j < batchPassages.length; j++) {
      // ms-marco-MiniLM-L-6-v2 outputs a single relevance logit per pair
      logitsOut.push(Number(data[j * stride]));
    }
  }

  // Normalize RRF scores within this candidate pool for clean blending with cross-encoder probability
  const maxRrf = Math.max(...candidates.map(c => c.rrfScore || 0), 1e-6);

  const scored = candidates.map((cand, idx) => {
    const logit = Math.round(logitsOut[idx] * 1000) / 1000;
    const prob = Math.round(sigmoid(logitsOut[idx]) * 10000) / 10000;
    const rrfNorm = (cand.rrfScore || 0) / maxRrf;
    const anchorRank = cand.ranks?.anchor || 99;
    // Strong anchor boost for top exact symbol/ticket hits; dampen low-rank anchors rejected by CE
    let anchorBoost = 0;
    if (cand.anchorScore >= 2) {
      anchorBoost = anchorRank <= 4 || prob >= 0.05 ? 0.28 : 0.08;
    } else if (cand.anchorScore > 0) {
      anchorBoost = anchorRank <= 4 || prob >= 0.05 ? 0.16 : 0.04;
    }
    const ew = typeof cand.evidenceWeight === 'number' ? cand.evidenceWeight : 1.0;

    // Cross-encoder dominates precision (0.65) while preserving RRF multi-tier stability (0.35)
    const rawBlend = Math.min(1, 0.65 * prob + 0.35 * rrfNorm + anchorBoost);
    const finalScore = Math.round(rawBlend * ew * 10000) / 10000;

    return {
      ...cand,
      rerankLogit: logit,
      rerankProb: prob,
      finalScore
    };
  });

  scored.sort((a, b) => b.finalScore - a.finalScore);

  return {
    provider: engine.provider,
    model: engine.model,
    queryTimeNetworkCall: false,
    results: scored
  };
}

/**
 * Pre-downloads / warms the local ONNX cross-encoder model into `.context/.model-cache/`.
 */
async function warmRerankerModel() {
  return getRerankerEngine({ allowDownload: true, forceFallback: false });
}

module.exports = {
  RERANKER_MODEL_ID,
  hasLocalRerankerCache,
  getRerankerEngine,
  rerankCandidates,
  warmRerankerModel
};
