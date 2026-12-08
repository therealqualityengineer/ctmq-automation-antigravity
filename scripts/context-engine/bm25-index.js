const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tokenize, tokenizeQuery } = require('./tokenizer');

const DEFAULT_K1 = 1.2;
const DEFAULT_B = 0.75;

// True BM25F per-field weights & length-normalization factors:
// - Short identity fields (name, signature) use gentler b so a Page Object class with
//   many methods is never penalized on its class-name match.
// - Full code body uses standard b = 0.75 for strong length fairness.
const FIELD_CONFIG = {
  name: { weight: 3.5, b: 0.4, bit: 1 },
  signature: { weight: 2.0, b: 0.5, bit: 2 },
  symbols: { weight: 1.5, b: 0.5, bit: 4 },
  body: { weight: 1.0, b: DEFAULT_B, bit: 8 }
};

const FIELD_NAMES = Object.keys(FIELD_CONFIG);

function decodeFieldMask(mask) {
  const fields = [];
  for (const name of FIELD_NAMES) {
    if (mask & FIELD_CONFIG[name].bit) fields.push(name);
  }
  return fields;
}

/**
 * Extracts structured searchable fields from any chunk across all 3 corpora:
 * - Corpus 1 (Jira + Test Plans + Manual Reports)
 * - Corpus 2 (Domain Knowledge & Gotcha Docs + Exploration Reports)
 * - Corpus 3 (TypeScript AST Code Chunks: classes, methods, data, tests, fixtures, utils)
 *
 * Unlike the legacy keyword scorer, indexes the FULL chunk body with zero 300-char cutoff.
 */
function extractChunkFields(chunk) {
  const methodsNames = Array.isArray(chunk.methodsSummary)
    ? chunk.methodsSummary.map(m => m.signature || m.name || '').join(' ')
    : '';

  return {
    name: [
      chunk.name || '',
      chunk.ticketKey || '',
      chunk.tcId || '',
      chunk.heading || ''
    ].filter(Boolean).join(' '),
    signature: [
      chunk.signature || '',
      chunk.parent || '',
      chunk.sectionPath || '',
      chunk.module || '',
      chunk.issueType || '',
      chunk.docType || '',
      chunk.file || ''
    ].filter(Boolean).join(' '),
    symbols: [
      Array.isArray(chunk.properties) ? chunk.properties.join(' ') : '',
      Array.isArray(chunk.locatorsDefined) ? chunk.locatorsDefined.join(' ') : '',
      Array.isArray(chunk.locatorsUsed) ? chunk.locatorsUsed.join(' ') : '',
      Array.isArray(chunk.fixtures) ? chunk.fixtures.join(' ') : '',
      Array.isArray(chunk.labels) ? chunk.labels.join(' ') : '',
      Array.isArray(chunk.linkedIssues) ? chunk.linkedIssues.join(' ') : '',
      chunk.status || '',
      chunk.testType || '',
      methodsNames
    ].filter(Boolean).join(' '),
    body: chunk.code || chunk.text || ''
  };
}

/**
 * Computes a fast fingerprint of the chunk set so stale BM25 indexes are auto-detected.
 */
function computeCorpusHash(chunks, corpusGeneratedAt = '') {
  const hash = crypto.createHash('sha256');
  hash.update('bm25f-v1.2|');
  hash.update(String(corpusGeneratedAt || ''));
  hash.update('|');
  hash.update(String(chunks.length));
  for (const c of chunks) {
    hash.update('|');
    hash.update(c.id || '');
    hash.update(':');
    hash.update(String(c.endLine || 0));
    if (c.contentHash) {
      hash.update(':');
      hash.update(String(c.contentHash));
    }
  }
  return hash.digest('hex').slice(0, 16);
}

/**
 * Builds a true BM25F (field-weighted, per-field length-normalized) index.
 *
 * Pass 1 tokenizes each field per document and computes average field lengths.
 * Pass 2 computes normalized BM25F pseudo-term frequencies:
 *   tf_tilde(t, d) = sum_f [ w_f * tf_f(t, d) / (1 - b_f + b_f * |d_f| / avgDL_f) ]
 *
 * @param {Array<object>} chunks
 * @param {object} [options]
 * @returns {object} Serializable BM25F index object
 */
function buildBm25Index(chunks, options = {}) {
  const k1 = options.k1 ?? DEFAULT_K1;
  const b = options.b ?? DEFAULT_B;
  const corpusName = options.corpusName || 'code';
  const corpusGeneratedAt = options.corpusGeneratedAt || '';

  const totalFieldLengths = Object.fromEntries(FIELD_NAMES.map(f => [f, 0]));
  const nonEmptyFieldCounts = Object.fromEntries(FIELD_NAMES.map(f => [f, 0]));
  const tokenizedDocs = [];

  // Pass 1: Tokenize every field and gather per-field averages
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const fields = extractChunkFields(chunk);
    const fieldTokens = Object.create(null);

    for (const f of FIELD_NAMES) {
      const tokens = tokenize(fields[f]);
      fieldTokens[f] = tokens;
      if (tokens.length > 0) {
        totalFieldLengths[f] += tokens.length;
        nonEmptyFieldCounts[f] += 1;
      }
    }

    tokenizedDocs.push({ idx: i, chunk, fieldTokens });
  }

  const avgFieldLengths = Object.create(null);
  for (const f of FIELD_NAMES) {
    const avg = nonEmptyFieldCounts[f] > 0 ? totalFieldLengths[f] / nonEmptyFieldCounts[f] : 1;
    avgFieldLengths[f] = Math.round(avg * 100) / 100;
  }

  // Pass 2: Compute BM25F normalized pseudo-TFs and collection DF
  const df = Object.create(null);
  const docs = [];
  let totalDocLength = 0;

  for (const { idx, chunk, fieldTokens } of tokenizedDocs) {
    const tfNorm = Object.create(null);
    const fieldMask = Object.create(null);
    let docLength = 0;

    for (const f of FIELD_NAMES) {
      const tokens = fieldTokens[f];
      if (tokens.length === 0) continue;

      docLength += tokens.length;
      const cfg = FIELD_CONFIG[f];
      const fieldB = f === 'body' ? b : cfg.b;
      const denom = 1 - fieldB + fieldB * (tokens.length / Math.max(avgFieldLengths[f], 1));

      // Count raw TF within this field
      const localTf = Object.create(null);
      for (const token of tokens) {
        localTf[token] = (localTf[token] || 0) + 1;
      }

      for (const [token, count] of Object.entries(localTf)) {
        tfNorm[token] = (tfNorm[token] || 0) + (cfg.weight * count) / denom;
        fieldMask[token] = (fieldMask[token] || 0) | cfg.bit;
      }
    }

    const uniqueTerms = Object.keys(tfNorm);
    for (const term of uniqueTerms) {
      df[term] = (df[term] || 0) + 1;
    }

    const compactTf = Object.create(null);
    for (const term of uniqueTerms) {
      compactTf[term] = Math.round(tfNorm[term] * 100) / 100;
    }

    totalDocLength += docLength;
    const docEntry = {
      idx,
      id: chunk.id,
      kind: chunk.kind,
      nameLower: (chunk.name || chunk.ticketKey || '').toLowerCase(),
      dl: docLength,
      tf: compactTf,
      fm: fieldMask
    };
    if (typeof chunk.evidenceWeight === 'number' && chunk.evidenceWeight !== 1.0) {
      docEntry.ew = chunk.evidenceWeight;
    }
    docs.push(docEntry);
  }

  const totalDocs = docs.length;
  const avgDocLength = totalDocs > 0 ? totalDocLength / totalDocs : 0;

  return {
    metadata: {
      version: '1.1.0',
      algorithm: 'Okapi BM25F (Per-Field Length Normalized + Shared Code/QA Tokenizer)',
      corpusName,
      corpusHash: computeCorpusHash(chunks, corpusGeneratedAt),
      builtAt: new Date().toISOString(),
      k1,
      b,
      fieldConfig: FIELD_CONFIG,
      avgFieldLengths,
      totalDocs,
      avgDocLength: Math.round(avgDocLength * 100) / 100,
      vocabSize: Object.keys(df).length
    },
    df,
    docs
  };
}

/**
 * Computes BM25 IDF for a term given collection size N and document frequency docFreq.
 */
function computeIdf(N, docFreq) {
  if (!docFreq || docFreq <= 0 || N <= 0) return 0;
  return Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
}

/**
 * Searches a BM25F index for a query string and returns ranked results with
 * per-term score breakdowns for full transparency (--explain).
 *
 * @param {object} index - Output of buildBm25Index()
 * @param {string} query - Raw user/agent query string
 * @param {object} [options] - { kind, limit }
 * @returns {{ queryTokens: string[], termIdfs: Record<string, number>, results: Array<object> }}
 */
function searchBm25(index, query, options = {}) {
  const { kind = null, limit = 15 } = options;
  const queryTokens = tokenizeQuery(query);
  const rawQueryLower = (query || '').trim().toLowerCase();

  if (queryTokens.length === 0) {
    return { queryTokens: [], termIdfs: {}, results: [] };
  }

  const { k1, totalDocs: N } = index.metadata;

  // Precompute IDF for every query token
  const termIdfs = Object.create(null);
  for (const term of queryTokens) {
    termIdfs[term] = computeIdf(N, index.df[term] || 0);
  }

  const hits = [];

  for (const doc of index.docs) {
    if (kind && doc.kind !== kind) continue;

    let score = 0;
    const matchedTerms = [];

    for (const term of queryTokens) {
      const tfTilde = doc.tf[term];
      if (!tfTilde) continue;

      const idf = termIdfs[term];
      if (idf <= 0) continue;

      // BM25F saturation formula (field length normalization is already baked into tfTilde)
      const termScore = idf * ((tfTilde * (k1 + 1)) / (tfTilde + k1));
      score += termScore;

      matchedTerms.push({
        term,
        idf: Math.round(idf * 100) / 100,
        tf: tfTilde,
        contribution: Math.round(termScore * 100) / 100,
        fields: decodeFieldMask(doc.fm ? doc.fm[term] : 0)
      });
    }

    if (score <= 0) continue;

    // Gentle multi-term coverage boost: documents matching more distinct query terms
    // rank above documents repeating only a single term.
    if (queryTokens.length > 1 && matchedTerms.length > 1) {
      const coverageRatio = matchedTerms.length / queryTokens.length;
      score *= 1 + 0.25 * coverageRatio;
    }

    // Symbol-name precision boost (applied outside TF saturation so direct class/method/data
    // name matches like StatusOptionsPage outrank long test bodies that merely repeat a term).
    const nameMatchedCount = matchedTerms.filter(t => t.fields.includes('name')).length;
    if (nameMatchedCount > 0) {
      score *= 1 + 0.25 * (nameMatchedCount / queryTokens.length);
    }

    // Exact symbol / title / ticketKey match anchor boost
    let exactNameBoost = false;
    if (rawQueryLower && doc.nameLower === rawQueryLower) {
      score += 5.0;
      exactNameBoost = true;
    }

    // Apply Evidence Tier weighting (Active=1.0, Observed=0.75, Needs Verification=0.60, Refuted=0.05)
    const evidenceWeight = typeof doc.ew === 'number' ? doc.ew : 1.0;
    if (evidenceWeight !== 1.0) {
      score *= evidenceWeight;
    }

    matchedTerms.sort((a, bTerm) => bTerm.contribution - a.contribution);

    hits.push({
      idx: doc.idx,
      id: doc.id,
      kind: doc.kind,
      score: Math.round(score * 100) / 100,
      evidenceWeight,
      matchedCount: matchedTerms.length,
      totalQueryTerms: queryTokens.length,
      exactNameBoost,
      matchedTerms
    });
  }

  hits.sort((a, bHit) => bHit.score - a.score);

  return {
    queryTokens,
    termIdfs: Object.fromEntries(
      Object.entries(termIdfs).map(([k, v]) => [k, Math.round(v * 100) / 100])
    ),
    results: hits.slice(0, limit)
  };
}

/**
 * Writes a BM25 index to disk.
 */
function saveBm25Index(index, filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(index), 'utf-8');
}

/**
 * Loads a BM25 index from disk if present and fresh; returns null otherwise.
 */
function loadBm25Index(filePath, expectedHash = null) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (!parsed || !parsed.metadata || !parsed.df || !Array.isArray(parsed.docs)) {
      return null;
    }
    if (expectedHash && parsed.metadata.corpusHash !== expectedHash) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

module.exports = {
  DEFAULT_K1,
  DEFAULT_B,
  FIELD_CONFIG,
  extractChunkFields,
  computeCorpusHash,
  buildBm25Index,
  computeIdf,
  searchBm25,
  saveBm25Index,
  loadBm25Index
};
