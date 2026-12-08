/**
 * Zero-Server Quantized `int8` Binary Vector Store (Phase 5.3)
 *
 * Stores symmetric per-vector `int8` quantized embeddings in compact raw binary files
 * paired with lightweight JSON sidecars per corpus:
 *   - `.context/jira.i8` + `.context/jira.i8.json`
 *   - `.context/docs.i8` + `.context/docs.i8.json`
 *   - `.context/code.i8` + `.context/code.i8.json`
 *
 * Properties:
 * - ~22× smaller than float32 JSON arrays (~570 KB total for 1,500 chunks × 384d).
 * - Zero external vector database server required; loads & searches in <5ms in RAM.
 * - Incremental `contentHash` cache reuse: unchanged chunks copy their quantized slice
 *   directly without re-running the embedding model.
 * - Strictly honors `queryTimeNetworkCall: false` at search time.
 */

const fs = require('fs');
const path = require('path');
const {
  EMBEDDING_DIMS,
  chunkToEmbeddingText,
  embedBatch,
  embedQuery,
  getEmbeddingEngine
} = require('./embeddings');

const REPO_ROOT = path.resolve(__dirname, '../../');
const CONTEXT_DIR = path.join(REPO_ROOT, '.context');

function getStorePaths(corpusName) {
  return {
    binPath: path.join(CONTEXT_DIR, `${corpusName}.i8`),
    metaPath: path.join(CONTEXT_DIR, `${corpusName}.i8.json`)
  };
}

/**
 * Symmetric per-vector `int8` quantization:
 *   scale = max(|v[i]|) / 127
 *   q[i]  = clamp(-127, 127, round(v[i] / scale))
 */
function quantizeVector(floatVec) {
  const dims = floatVec.length;
  let maxAbs = 0;
  for (let i = 0; i < dims; i++) {
    const a = Math.abs(floatVec[i]);
    if (a > maxAbs) maxAbs = a;
  }

  const scale = maxAbs > 1e-12 ? maxAbs / 127 : 1;
  const invScale = maxAbs > 1e-12 ? 127 / maxAbs : 0;
  const q = new Int8Array(dims);
  let sumSq = 0;

  for (let i = 0; i < dims; i++) {
    let val = Math.round(floatVec[i] * invScale);
    if (val > 127) val = 127;
    else if (val < -127) val = -127;
    q[i] = val;
    sumSq += val * val;
  }

  return {
    quantized: q,
    scale: Number(scale.toPrecision(7)),
    qNorm: Math.round(Math.sqrt(sumSq) * 1000) / 1000
  };
}

/**
 * Dequantizes an `Int8Array` slice back to `Float32Array` (useful for fidelity audits).
 */
function dequantizeVector(int8Vec, scale) {
  const out = new Float32Array(int8Vec.length);
  for (let i = 0; i < int8Vec.length; i++) {
    out[i] = int8Vec[i] * scale;
  }
  return out;
}

/**
 * Computes float32 cosine similarity (used by verification suite).
 */
function cosineFloat(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 1e-12 ? dot / denom : 0;
}

/**
 * Computes fast quantized cosine similarity directly on Int8Arrays without dequantizing.
 * Because symmetric per-vector quantization scales all components uniformly by `scale`,
 * `scale` cancels out in the cosine ratio:
 *   cos(s_a * q_a, s_b * q_b) = (q_a · q_b) / (||q_a|| * ||q_b||)
 */
function cosineInt8Slice(qQuery, qQueryNorm, allBytes, offset, dims, qDocNorm) {
  if (qQueryNorm <= 1e-12 || qDocNorm <= 1e-12) return 0;
  let dot = 0;
  for (let i = 0; i < dims; i++) {
    dot += qQuery[i] * allBytes[offset + i];
  }
  return dot / (qQueryNorm * qDocNorm);
}

/**
 * Loads an existing binary `int8` store from disk, or returns null if missing/corrupt.
 */
function loadVectorStore(corpusName) {
  const { binPath, metaPath } = getStorePaths(corpusName);
  if (!fs.existsSync(binPath) || !fs.existsSync(metaPath)) return null;

  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
    const rawBuf = fs.readFileSync(binPath);
    const dims = meta?.metadata?.dims || EMBEDDING_DIMS;
    const expectedBytes = (meta?.entries?.length || 0) * dims;
    if (rawBuf.byteLength !== expectedBytes) return null;

    const vectors = new Int8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength);
    return { meta, vectors };
  } catch {
    return null;
  }
}

/**
 * Saves an `int8` vector store (`.i8` raw binary + `.i8.json` sidecar) to `.context/`.
 */
function saveVectorStore(corpusName, metadata, entries, vectorsInt8) {
  if (!fs.existsSync(CONTEXT_DIR)) {
    fs.mkdirSync(CONTEXT_DIR, { recursive: true });
  }
  const { binPath, metaPath } = getStorePaths(corpusName);

  const buf = Buffer.from(vectorsInt8.buffer, vectorsInt8.byteOffset, vectorsInt8.byteLength);
  fs.writeFileSync(binPath, buf);
  fs.writeFileSync(metaPath, JSON.stringify({ metadata, entries }), 'utf-8');

  return {
    binBytes: buf.byteLength,
    metaBytes: fs.statSync(metaPath).size
  };
}

/**
 * Builds or incrementally updates the quantized `int8` vector store for one corpus.
 * Reuses existing vectors whenever `contentHash` + `provider` + `dims` match!
 */
async function buildVectorStoreForCorpus(corpusName, corpusData, options = {}) {
  const { allowDownload = true, forceFallback = false, silent = false } = options;
  const start = Date.now();
  const chunks = corpusData.chunks || [];

  // Probe active provider upfront so incremental reuse matches the exact model/provider
  const activeEngine = await getEmbeddingEngine({ allowDownload, forceFallback });
  const existing = loadVectorStore(corpusName);

  // Guardrail: never silently downgrade a real ONNX vector store to hash-fallback during offline sync
  if (
    existing &&
    existing.meta?.metadata?.provider &&
    existing.meta.metadata.provider !== 'hash-fallback' &&
    activeEngine.provider === 'hash-fallback' &&
    !forceFallback
  ) {
    const { binPath, metaPath } = getStorePaths(corpusName);
    if (!silent) {
      console.warn(
        `⚠️  Preserving existing [${corpusName}] ${existing.meta.metadata.provider} vectors ` +
        `(ONNX cache unavailable offline; run \`npm run index:build\` with network once to refresh model cache).`
      );
    }
    return {
      corpusName,
      provider: existing.meta.metadata.provider,
      model: existing.meta.metadata.model,
      dims: existing.meta.metadata.dims,
      totalVectors: existing.meta.entries.length,
      reused: existing.meta.entries.length,
      embedded: 0,
      binBytes: fs.statSync(binPath).size,
      metaBytes: fs.statSync(metaPath).size,
      elapsedMs: Date.now() - start,
      preservedExisting: true
    };
  }

  const canReuse =
    existing &&
    existing.meta?.metadata?.provider === activeEngine.provider &&
    existing.meta?.metadata?.dims === activeEngine.dims;

  // Build hash -> previous vector slice map for O(1) incremental cache reuse
  const prevByHash = new Map();
  if (canReuse) {
    const dims = existing.meta.metadata.dims;
    existing.meta.entries.forEach((entry, pos) => {
      if (entry.contentHash) {
        prevByHash.set(entry.contentHash, {
          entry,
          slice: existing.vectors.subarray(pos * dims, (pos + 1) * dims)
        });
      }
    });
  }

  const dims = activeEngine.dims;
  const totalVectors = chunks.length;
  const allVectors = new Int8Array(totalVectors * dims);
  const entries = new Array(totalVectors);

  const toEmbedIndices = [];
  const toEmbedTexts = [];
  let reusedCount = 0;

  for (let i = 0; i < totalVectors; i++) {
    const chunk = chunks[i];
    const cached = chunk.contentHash ? prevByHash.get(chunk.contentHash) : null;

    if (cached) {
      allVectors.set(cached.slice, i * dims);
      const entry = {
        idx: i,
        id: chunk.id,
        kind: chunk.kind,
        contentHash: chunk.contentHash,
        scale: cached.entry.scale,
        qNorm: cached.entry.qNorm
      };
      if (typeof chunk.evidenceWeight === 'number' && chunk.evidenceWeight !== 1.0) {
        entry.ew = chunk.evidenceWeight;
      }
      entries[i] = entry;
      reusedCount++;
    } else {
      toEmbedIndices.push(i);
      toEmbedTexts.push(chunkToEmbeddingText(chunk));
    }
  }

  let provider = activeEngine.provider;
  let model = activeEngine.model;

  if (toEmbedTexts.length > 0) {
    const embedOut = await embedBatch(toEmbedTexts, {
      allowDownload,
      forceFallback
    });
    provider = embedOut.provider;
    model = embedOut.model;

    for (let k = 0; k < toEmbedIndices.length; k++) {
      const idx = toEmbedIndices[k];
      const chunk = chunks[idx];
      const { quantized, scale, qNorm } = quantizeVector(embedOut.vectors[k]);
      allVectors.set(quantized, idx * dims);

      const entry = {
        idx,
        id: chunk.id,
        kind: chunk.kind,
        contentHash: chunk.contentHash || null,
        scale,
        qNorm
      };
      if (typeof chunk.evidenceWeight === 'number' && chunk.evidenceWeight !== 1.0) {
        entry.ew = chunk.evidenceWeight;
      }
      entries[idx] = entry;
    }
  }

  const metadata = {
    version: '1.0.0',
    corpusName,
    provider,
    model,
    dims,
    quantization: 'symmetric-int8',
    queryTimeNetworkCall: false,
    totalVectors,
    reusedFromCache: reusedCount,
    newlyEmbedded: toEmbedTexts.length,
    builtAt: new Date().toISOString()
  };

  const { binBytes, metaBytes } = saveVectorStore(corpusName, metadata, entries, allVectors);
  const elapsedMs = Date.now() - start;

  if (!silent) {
    const binKb = (binBytes / 1024).toFixed(1);
    const metaKb = (metaBytes / 1024).toFixed(1);
    console.log(
      `✅ Vector Store [${corpusName}]: .context/${corpusName}.i8 (${binKb} KB bin + ${metaKb} KB meta) | ` +
      `${totalVectors} vecs (${provider}, reused=${reusedCount}, new=${toEmbedTexts.length}, ${elapsedMs}ms)`
    );
  }

  return {
    corpusName,
    provider,
    model,
    dims,
    totalVectors,
    reused: reusedCount,
    embedded: toEmbedTexts.length,
    binBytes,
    metaBytes,
    elapsedMs
  };
}

/**
 * Builds/updates local `int8` vector stores across all 3 corpora (`jira`, `docs`, `code`).
 */
async function buildAllVectorStores(corporaMap, options = {}) {
  if (!options.silent) console.log('🧠 Building Local int8 Binary Vector Stores (Phase 5.3)...');

  const results = {};
  let totalVectors = 0;
  let reused = 0;
  let embedded = 0;
  let totalBytes = 0;
  let provider = 'unknown';

  for (const [name, corpusData] of Object.entries(corporaMap)) {
    const res = await buildVectorStoreForCorpus(name, corpusData, options);
    results[name] = res;
    totalVectors += res.totalVectors;
    reused += res.reused;
    embedded += res.embedded;
    totalBytes += res.binBytes + res.metaBytes;
    provider = res.provider;
  }

  return {
    provider,
    totalVectors,
    reused,
    embedded,
    totalKb: Math.round((totalBytes / 1024) * 10) / 10,
    byCorpus: results
  };
}

/**
 * Semantic cosine search directly over a corpus's quantized `int8` binary store.
 * Enforces `queryTimeNetworkCall: false`.
 */
async function searchVectorCorpus(corpusName, corpusData, query, options = {}) {
  const { kind = null, limit = 15 } = options;
  const store = loadVectorStore(corpusName);
  if (!store) {
    throw new Error(
      `Vector store .context/${corpusName}.i8 not found. Run \`npm run index:build\` first.`
    );
  }

  const { meta, vectors } = store;
  const dims = meta.metadata.dims;
  const forceFallback = meta.metadata.provider === 'hash-fallback';

  const qEmbed = await embedQuery(query, { forceFallback });
  if (qEmbed.provider !== meta.metadata.provider) {
    throw new Error(
      `Vector provider mismatch: store built with "${meta.metadata.provider}", query loaded "${qEmbed.provider}". Rebuild with \`npm run index:build\`.`
    );
  }

  const { quantized: qVec, qNorm: qQueryNorm } = quantizeVector(qEmbed.vector);
  const scored = [];

  for (let i = 0; i < meta.entries.length; i++) {
    const entry = meta.entries[i];
    if (kind && entry.kind !== kind) continue;

    let sim = cosineInt8Slice(qVec, qQueryNorm, vectors, i * dims, dims, entry.qNorm);
    const ew = typeof entry.ew === 'number' ? entry.ew : 1.0;
    if (ew !== 1.0) sim *= ew;

    scored.push({
      idx: entry.idx,
      id: entry.id,
      kind: entry.kind,
      score: Math.round(sim * 10000) / 10000,
      evidenceWeight: ew,
      chunk: corpusData.chunks[entry.idx]
    });
  }

  scored.sort((a, b) => b.score - a.score);

  return {
    provider: meta.metadata.provider,
    model: meta.metadata.model,
    dims,
    queryTimeNetworkCall: false,
    results: scored.slice(0, limit)
  };
}

module.exports = {
  getStorePaths,
  quantizeVector,
  dequantizeVector,
  cosineFloat,
  cosineInt8Slice,
  loadVectorStore,
  saveVectorStore,
  buildVectorStoreForCorpus,
  buildAllVectorStores,
  searchVectorCorpus
};
