/**
 * Local ONNX Embedding Engine (Phase 5.3)
 *
 * Uses local quantized ONNX `Xenova/bge-small-en-v1.5` (384 dimensions) via
 * `@huggingface/transformers`, cached under `.context/.model-cache/`.
 *
 * Guarantees:
 * - BGE query-prefix separation: `embedQuery()` prepends the official BGE retrieval
 *   instruction prefix while `embedBatch()` encodes passages raw.
 * - `queryTimeNetworkCall: false`: query-time inference ALWAYS uses `local_files_only: true`.
 * - Deterministic offline hashed-vector fallback if ONNX weights are unavailable,
 *   transparently flagged via `provider: 'hash-fallback'` vs `provider: 'bge-small-en-v1.5'`.
 */

const fs = require('fs');
const path = require('path');
const { tokenize } = require('./tokenizer');

const REPO_ROOT = path.resolve(__dirname, '../../');
const MODEL_CACHE_DIR = path.join(REPO_ROOT, '.context', '.model-cache');

const MODEL_ID = 'Xenova/bge-small-en-v1.5';
const EMBEDDING_DIMS = 384;
const BGE_QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';

let cachedPipeline = null;
let cachedProvider = null;

/**
 * Checks whether the local ONNX model cache already contains `Xenova/bge-small-en-v1.5`.
 */
function hasLocalModelCache() {
  const modelDir = path.join(MODEL_CACHE_DIR, ...MODEL_ID.split('/'));
  if (!fs.existsSync(modelDir)) return false;
  try {
    const entries = fs.readdirSync(modelDir, { recursive: true });
    return entries.some(f => String(f).endsWith('.onnx'));
  } catch {
    return false;
  }
}

/**
 * Loads the local ONNX feature-extraction pipeline once and caches it in-process.
 * @param {{ allowDownload?: boolean, forceFallback?: boolean }} [options]
 */
async function getEmbeddingEngine(options = {}) {
  const { allowDownload = false, forceFallback = false } = options;

  if (forceFallback || process.env.CTMQ_EMBED_FALLBACK === '1') {
    return { provider: 'hash-fallback', model: 'hash-384', dims: EMBEDDING_DIMS, extractor: null };
  }

  if (cachedPipeline && cachedProvider === 'bge-small-en-v1.5') {
    return { provider: cachedProvider, model: MODEL_ID, dims: EMBEDDING_DIMS, extractor: cachedPipeline };
  }

  const localCached = hasLocalModelCache();

  // If network download is disallowed (e.g. query time) and cache doesn't exist, fall back cleanly
  if (!allowDownload && !localCached) {
    return { provider: 'hash-fallback', model: 'hash-384', dims: EMBEDDING_DIMS, extractor: null };
  }

  try {
    const { pipeline, env } = await import('@huggingface/transformers');
    if (!fs.existsSync(MODEL_CACHE_DIR)) {
      fs.mkdirSync(MODEL_CACHE_DIR, { recursive: true });
    }
    env.cacheDir = MODEL_CACHE_DIR;
    env.allowLocalModels = true;

    let extractor = null;
    if (localCached) {
      // Always try local ONNX cache first (zero network call even during index:sync)
      try {
        env.allowRemoteModels = false;
        extractor = await pipeline('feature-extraction', MODEL_ID, {
          dtype: 'q8',
          local_files_only: true
        });
      } catch {
        extractor = null;
      }
    }

    if (!extractor && allowDownload) {
      env.allowRemoteModels = true;
      extractor = await pipeline('feature-extraction', MODEL_ID, {
        dtype: 'q8',
        local_files_only: false
      });
    }

    if (!extractor) {
      return { provider: 'hash-fallback', model: 'hash-384', dims: EMBEDDING_DIMS, extractor: null };
    }

    cachedPipeline = extractor;
    cachedProvider = 'bge-small-en-v1.5';
    return { provider: cachedProvider, model: MODEL_ID, dims: EMBEDDING_DIMS, extractor };
  } catch (err) {
    if (allowDownload) {
      console.warn(`⚠️  Local ONNX model load failed (${err.message}); falling back to offline hash embeddings.`);
    }
    return { provider: 'hash-fallback', model: 'hash-384', dims: EMBEDDING_DIMS, extractor: null };
  }
}

/**
 * L2-normalizes a Float32Array in place and returns it.
 */
function l2Normalize(vec) {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
  const norm = Math.sqrt(sumSq);
  if (norm > 1e-12) {
    for (let i = 0; i < vec.length; i++) vec[i] /= norm;
  }
  return vec;
}

/**
 * Fast 32-bit FNV-1a hash helper for deterministic offline feature hashing.
 */
function fnv1a(str, seed = 2166136261) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic 384d offline hashed-vector fallback using shared QA tokens + char trigrams.
 */
function hashEmbed(text, dims = EMBEDDING_DIMS) {
  const vec = new Float32Array(dims);
  const tokens = tokenize(text || '');

  for (const tok of tokens) {
    const h1 = fnv1a(tok, 2166136261);
    const sign1 = (fnv1a(tok, 0x9e3779b9) & 1) === 0 ? 1 : -1;
    vec[h1 % dims] += sign1 * 1.5;

    // Character 3-grams give mild morphological similarity even offline
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i++) {
        const tri = tok.slice(i, i + 3);
        const h2 = fnv1a(tri, 0x811c9dc5);
        const sign2 = (fnv1a(tri, 0x85ebca6b) & 1) === 0 ? 1 : -1;
        vec[h2 % dims] += sign2 * 0.35;
      }
    }
  }

  return l2Normalize(vec);
}

/**
 * Builds a concise, high-signal embedding passage (~1200 chars, fits within BGE's 512 tokens)
 * for any chunk across Corpus 1 (Jira), Corpus 2 (Docs), or Corpus 3 (Code).
 */
function chunkToEmbeddingText(chunk) {
  const parts = [];
  if (chunk.ticketKey) parts.push(`Ticket ${chunk.ticketKey}`);
  if (chunk.module) parts.push(`Module: ${chunk.module}`);
  if (chunk.kind) parts.push(`Kind: ${chunk.kind}`);
  if (chunk.name) parts.push(`Title: ${chunk.name}`);
  if (chunk.signature && chunk.signature !== chunk.name) parts.push(`Signature: ${chunk.signature}`);
  if (chunk.sectionPath) parts.push(`Section: ${chunk.sectionPath}`);
  if (Array.isArray(chunk.properties) && chunk.properties.length > 0) {
    parts.push(`Properties: ${chunk.properties.slice(0, 45).join(', ')}`);
  }
  if (Array.isArray(chunk.methodsSummary) && chunk.methodsSummary.length > 0) {
    const methodNames = chunk.methodsSummary
      .slice(0, 60)
      .map(m => m.name || m.signature)
      .filter(Boolean);
    if (methodNames.length > 0) {
      parts.push(`Methods: ${methodNames.join(', ')}`);
    }
  }
  if (Array.isArray(chunk.locatorsUsed) && chunk.locatorsUsed.length > 0) {
    parts.push(`Locators: ${chunk.locatorsUsed.slice(0, 12).join('; ')}`);
  }
  const body = (chunk.text || chunk.code || '').replace(/\s+/g, ' ').trim();
  if (body) parts.push(body.slice(0, 950));
  return parts.join('\n').slice(0, 1600);
}

/**
 * Encodes a batch of passage texts (NO BGE query prefix) into L2-normalized Float32Array vectors.
 */
async function embedBatch(texts, options = {}) {
  const { allowDownload = true, batchSize = 24, forceFallback = false, onProgress = null } = options;
  const engine = await getEmbeddingEngine({ allowDownload, forceFallback });

  if (!engine.extractor) {
    return {
      provider: engine.provider,
      model: engine.model,
      dims: engine.dims,
      vectors: texts.map(t => hashEmbed(t, engine.dims))
    };
  }

  const vectors = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const slice = texts.slice(i, i + batchSize);
    const output = await engine.extractor(slice, { pooling: 'mean', normalize: true });
    const flat = output.data;
    const dims = output.dims[output.dims.length - 1];

    for (let j = 0; j < slice.length; j++) {
      const vec = new Float32Array(dims);
      const offset = j * dims;
      for (let d = 0; d < dims; d++) {
        vec[d] = flat[offset + d];
      }
      vectors.push(vec);
    }

    if (typeof onProgress === 'function') {
      onProgress(Math.min(i + slice.length, texts.length), texts.length);
    }
  }

  return {
    provider: engine.provider,
    model: engine.model,
    dims: engine.dims,
    vectors
  };
}

/**
 * Encodes a single search query with BGE query-prefix separation.
 * Strictly enforces `queryTimeNetworkCall: false` (allowDownload = false).
 */
async function embedQuery(query, options = {}) {
  const { forceFallback = false } = options;
  const engine = await getEmbeddingEngine({ allowDownload: false, forceFallback });

  if (!engine.extractor) {
    return {
      provider: engine.provider,
      model: engine.model,
      dims: engine.dims,
      vector: hashEmbed(query, engine.dims)
    };
  }

  const prefixed = `${BGE_QUERY_PREFIX}${(query || '').trim()}`;
  const output = await engine.extractor(prefixed, { pooling: 'mean', normalize: true });
  const dims = output.dims[output.dims.length - 1];
  const vec = new Float32Array(dims);
  for (let d = 0; d < dims; d++) {
    vec[d] = output.data[d];
  }

  return {
    provider: engine.provider,
    model: engine.model,
    dims,
    vector: vec
  };
}

module.exports = {
  MODEL_ID,
  EMBEDDING_DIMS,
  BGE_QUERY_PREFIX,
  MODEL_CACHE_DIR,
  hasLocalModelCache,
  getEmbeddingEngine,
  hashEmbed,
  l2Normalize,
  chunkToEmbeddingText,
  embedBatch,
  embedQuery
};
