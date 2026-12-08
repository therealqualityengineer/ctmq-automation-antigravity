/**
 * Unified 3-Corpus Index Builder & Sync Orchestrator (Phase 5.2 / 5.3)
 *
 * Builds / synchronizes all 3 knowledge corpora:
 *   - Corpus 1: Jira Tickets + Test Plans + Manual Reports (`.context/jira-corpus.json`, `bm25-jira.json`, `jira.i8`)
 *   - Corpus 2: Domain & Evidence Docs (`.context/docs-corpus.json`, `bm25-docs.json`, `docs.i8`)
 *   - Corpus 3: TypeScript AST Code Corpus (`.context/code-corpus.json`, `bm25-code.json`, `code.i8`)
 *
 * Usage:
 *   node scripts/context-engine/build-all.js [--sync] [--no-vectors] [--import <jira-json>] [--since <ISO>]
 */

const fs = require('fs');
const path = require('path');
const { buildJiraCorpus } = require('./jira-chunker');
const { buildDocsCorpus } = require('./doc-chunker');
const { buildCodeCorpus } = require('./ast-chunker');
const { buildKnowledgeGraph } = require('./graph-builder');

const VECTOR_STORE_PATH = path.join(__dirname, 'vector-store.js');
const RERANKER_PATH = path.join(__dirname, 'reranker.js');

function parseArgs(argv = process.argv.slice(2)) {
  const opts = {
    sync: false,
    withVectors: true,
    importPath: null,
    since: null
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--sync') opts.sync = true;
    else if (argv[i] === '--no-vectors') opts.withVectors = false;
    else if (argv[i] === '--import' && argv[i + 1]) {
      opts.importPath = path.resolve(argv[i + 1]);
      i++;
    } else if (argv[i] === '--since' && argv[i + 1]) {
      opts.since = argv[i + 1];
      i++;
    }
  }
  return opts;
}

async function buildAll(options = {}) {
  const start = Date.now();
  const modeLabel = options.sync ? 'INCREMENTAL SYNC' : 'FULL BUILD';
  console.log(`\n🏗️  3-Corpus Knowledge Engine — ${modeLabel}`);
  console.log('='.repeat(72));

  // 1. Corpus 1: Jira + Test Plans + Manual Reports
  const jiraOut = await buildJiraCorpus({
    importPath: options.importPath || null,
    since: options.since || null,
    fetchRest: true
  });
  console.log('');

  // 2. Corpus 2: Curated Domain & Evidence Docs
  const docsOut = buildDocsCorpus();
  console.log('');

  // 3. Corpus 3: TypeScript AST Code Corpus v2
  const codeOut = buildCodeCorpus();
  console.log('');

  // 4. Phase 5.3: Local int8 Vector Stores (auto-enabled once vector-store.js is installed)
  let vectorStats = null;
  if (options.withVectors && fs.existsSync(VECTOR_STORE_PATH)) {
    const { buildAllVectorStores } = require('./vector-store');
    vectorStats = await buildAllVectorStores({
      jira: jiraOut.corpus,
      docs: docsOut.corpus,
      code: codeOut.corpus
    });
    console.log('');
  }

  // 5. Phase 6.1: Partitioned Knowledge Graph (graph-structural.json + graph-tickets.json)
  const graphOut = buildKnowledgeGraph();
  console.log('');

  // 6. Phase 6.2: Warm local ONNX Cross-Encoder Reranker during full builds (never blocks offline sync)
  let rerankerProvider = null;
  if (!options.sync && options.withVectors && fs.existsSync(RERANKER_PATH)) {
    const { warmRerankerModel } = require('./reranker');
    const rk = await warmRerankerModel();
    rerankerProvider = rk.provider;
    console.log(`🎯 Cross-Encoder Reranker Ready: ${rk.provider} (${rk.model})\n`);
  }

  const totalChunks =
    jiraOut.corpus.chunks.length +
    docsOut.corpus.chunks.length +
    codeOut.corpus.chunks.length;
  const totalRedactions =
    (jiraOut.corpus.metadata.redactions || 0) +
    (docsOut.corpus.metadata.redactions || 0) +
    (codeOut.corpus.metadata.redactions || 0);
  const elapsedSec = ((Date.now() - start) / 1000).toFixed(2);

  console.log('='.repeat(72));
  console.log(`✅ 3-Corpus + Graph ${modeLabel} Complete in ${elapsedSec}s`);
  console.log(`   • Corpus 1 (Jira & Test Plans): ${jiraOut.corpus.chunks.length} chunks`);
  console.log(`   • Corpus 2 (Domain & Gotcha Docs): ${docsOut.corpus.chunks.length} chunks`);
  console.log(`   • Corpus 3 (TypeScript Code AST): ${codeOut.corpus.chunks.length} chunks`);
  console.log(`   • Total Indexed Chunks: ${totalChunks} | Secrets Redacted: ${totalRedactions}`);
  if (vectorStats) {
    console.log(
      `   • Local int8 Vectors: ${vectorStats.totalVectors} vectors (${vectorStats.provider}, reused=${vectorStats.reused}, embedded=${vectorStats.embedded}, disk=${vectorStats.totalKb} KB)`
    );
  }
  console.log(
    `   • Partitioned Graph: structural=${graphOut.structuralGraph.metadata.totalNodes}n/${graphOut.structuralGraph.metadata.totalEdges}e | ` +
    `tickets=${graphOut.ticketsGraph.metadata.totalNodes}n/${graphOut.ticketsGraph.metadata.totalEdges}e`
  );
  if (rerankerProvider) {
    console.log(`   • Cross-Encoder Reranker: ${rerankerProvider}`);
  }
  console.log('='.repeat(72) + '\n');

  return { jira: jiraOut, docs: docsOut, code: codeOut, vectorStats, graphOut, rerankerProvider };
}

if (require.main === module) {
  const opts = parseArgs();
  buildAll(opts).catch(err => {
    console.error('❌ 3-Corpus build failed:', err);
    process.exit(1);
  });
}

module.exports = { buildAll };
