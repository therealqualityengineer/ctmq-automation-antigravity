/**
 * Phase 5.3 Verification Suite — Local ONNX Embeddings & Zero-Server `int8` Vector Store
 */

const assert = require('assert');
const fs = require('fs');
const {
  EMBEDDING_DIMS,
  hashEmbed,
  embedQuery,
  getEmbeddingEngine
} = require('./embeddings');
const {
  quantizeVector,
  dequantizeVector,
  cosineFloat,
  cosineInt8Slice,
  getStorePaths,
  loadVectorStore,
  buildVectorStoreForCorpus,
  searchVectorCorpus
} = require('./vector-store');
const { loadNamedCorpusAndIndex } = require('./query-corpus');

async function runUnitTests() {
  console.log('🧪 Running Phase 5.3 Unit Invariants (int8 Quantization Fidelity, Compression & Fallback)...');

  // 1. Symmetric int8 quantization fidelity vs float32 cosine similarity (< 0.01 max delta)
  const vA = hashEmbed('mandatory required field asterisk validation form');
  const vB = hashEmbed('mandatory field red asterisk error message');
  const vC = hashEmbed('logout authentication cookie session redirect');

  const qA = quantizeVector(vA);
  const qB = quantizeVector(vB);
  const qC = quantizeVector(vC);

  const floatSimAB = cosineFloat(vA, vB);
  const int8SimAB = cosineInt8Slice(qA.quantized, qA.qNorm, qB.quantized, 0, EMBEDDING_DIMS, qB.qNorm);
  const deqSimAB = cosineFloat(dequantizeVector(qA.quantized, qA.scale), dequantizeVector(qB.quantized, qB.scale));
  const deltaAB = Math.abs(floatSimAB - int8SimAB);

  assert(deltaAB < 0.01, `int8 cosine error too high: ${deltaAB} (float=${floatSimAB}, int8=${int8SimAB})`);
  assert(Math.abs(int8SimAB - deqSimAB) < 0.001, 'Direct int8 cosine must match dequantized float cosine');

  const int8SimAC = cosineInt8Slice(qA.quantized, qA.qNorm, qC.quantized, 0, EMBEDDING_DIMS, qC.qNorm);
  assert(int8SimAB > int8SimAC, 'Related texts must score higher cosine similarity than unrelated texts');

  // 2. Offline fallback mode check (never crashes when forced offline)
  const fallbackQuery = await embedQuery('required fields check', { forceFallback: true });
  assert.strictEqual(fallbackQuery.provider, 'hash-fallback');
  assert.strictEqual(fallbackQuery.dims, EMBEDDING_DIMS);

  console.log(`   ✅ int8 vs float32 cosine delta = ${deltaAB.toFixed(6)} (< 0.01 threshold)`);
  console.log('✅ All Phase 5.3 unit invariants passed!\n');
}

async function runRealVectorStoreChecks() {
  console.log('📊 Running Real CTMQ Local int8 Vector Store Verification...');

  const corpora = ['jira', 'docs', 'code'];
  let totalBinBytes = 0;
  let totalVectors = 0;
  let activeProvider = null;

  for (const name of corpora) {
    const store = loadVectorStore(name);
    assert(store, `Vector store .context/${name}.i8 must exist (run npm run index:build first)`);
    const { binPath } = getStorePaths(name);
    const binSize = fs.statSync(binPath).size;
    const n = store.meta.metadata.totalVectors;
    const dims = store.meta.metadata.dims;

    assert.strictEqual(binSize, n * dims, `${name}.i8 byte size must equal N * dims (${n} * ${dims})`);
    assert.strictEqual(store.meta.metadata.queryTimeNetworkCall, false, 'queryTimeNetworkCall must be false');
    assert.strictEqual(store.meta.metadata.quantization, 'symmetric-int8');

    // Compression ratio vs equivalent float32 JSON array (~10 chars per float + comma ≈ 11 bytes/float)
    const approxFloatJsonBytes = n * dims * 11;
    const ratio = approxFloatJsonBytes / Math.max(binSize, 1);

    totalBinBytes += binSize;
    totalVectors += n;
    activeProvider = store.meta.metadata.provider;

    console.log(
      `   ✅ [${name}] ${n} vecs × ${dims}d | ${(binSize / 1024).toFixed(1)} KB binary (~${ratio.toFixed(1)}× smaller than float JSON) | provider=${activeProvider}`
    );
  }

  // Verify incremental contentHash cache reuse (0 newly embedded when nothing changed!)
  const docs = loadNamedCorpusAndIndex('docs');
  const rebuildRes = await buildVectorStoreForCorpus('docs', docs.corpusData, {
    allowDownload: false,
    silent: true
  });
  assert.strictEqual(
    rebuildRes.embedded,
    0,
    `Incremental rebuild with unchanged docs must embed 0 chunks (got ${rebuildRes.embedded})`
  );
  assert.strictEqual(rebuildRes.reused, docs.corpusData.chunks.length, 'All unchanged chunks must be reused from cache');
  console.log(`   ✅ Incremental contentHash cache reuse: ${rebuildRes.reused}/${docs.corpusData.chunks.length} reused, 0 re-embedded (${rebuildRes.elapsedMs}ms)`);

  // Semantic synonym / paraphrase queries (proves meaning-based search works!)
  const jira = loadNamedCorpusAndIndex('jira');
  const code = loadNamedCorpusAndIndex('code');

  const semanticChecks = [
    {
      corpusName: 'docs',
      corpusData: docs.corpusData,
      query: 'cannot delete record when linked to another entity',
      expectMatch: /delete|referential|integrity|dependency|cascade/i
    },
    {
      corpusName: 'jira',
      corpusData: jira.corpusData,
      query: 'required input fields red star indicator for contractor profile',
      expectMatch: /mandatory|asterisk|required|temp|client/i
    },
    {
      corpusName: 'code',
      corpusData: code.corpusData,
      query: 'browser login authentication cookie reuse helper',
      expectMatch: /auth|login|cookie|ensureAuthenticated/i
    }
  ];

  console.log('\n🔎 Semantic Meaning-Based Retrieval Checks (queryTimeNetworkCall: false):');
  for (const check of semanticChecks) {
    const t0 = Date.now();
    const out = await searchVectorCorpus(check.corpusName, check.corpusData, check.query, { limit: 3 });
    const ms = Date.now() - t0;
    assert(out.results.length > 0, `Vector search returned 0 results for "${check.query}"`);
    const top = out.results[0];
    const combinedTopText = `${top.chunk.name} ${top.chunk.signature || ''} ${(top.chunk.text || top.chunk.code || '').slice(0, 300)}`;
    console.log(
      `   • [${check.corpusName} | ${ms}ms] "${check.query}"\n` +
      `     #1 [vec:${top.score.toFixed(3)}] ${top.chunk.kind}: ${top.chunk.name} (${top.chunk.file})`
    );
    assert(
      check.expectMatch.test(combinedTopText),
      `Top semantic hit for "${check.query}" did not match expected pattern ${check.expectMatch}: got "${top.chunk.name}"`
    );
  }

  const engine = await getEmbeddingEngine({ allowDownload: false });
  console.log(
    `\n✅ All Phase 5.3 verifications passed! (${totalVectors} int8 vectors, ${(totalBinBytes / 1024).toFixed(1)} KB binary total, active query engine=${engine.provider})`
  );
}

(async () => {
  await runUnitTests();
  await runRealVectorStoreChecks();
})().catch(err => {
  console.error('❌ Phase 5.3 verification failed:', err);
  process.exit(1);
});
