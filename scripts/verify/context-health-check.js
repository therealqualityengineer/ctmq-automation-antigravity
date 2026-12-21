/**
 * Phase 7.3 — Context Index & Knowledge Freshness Health Check (`context-health-check.js`)
 *
 * Verifies `.context/` integrity, vector-store alignment, and source-vs-index freshness:
 *   1. All required artifacts exist (3 corpora, 3 BM25F indexes, 3 int8 vector stores + sidecars,
 *      2 partitioned knowledge graphs).
 *   2. Vector counts strictly match corpus chunk counts, and ONNX `bge-small-en-v1.5` is active
 *      whenever local ONNX cache is present (no silent hash-fallback downgrade).
 *   3. Source-file mtime freshness: fails closed if any code (`pages/`, `tests/`, `fixtures/`,
 *      `test-data/`, `utils/`), domain doc (`context_docs/application_knowledge.md`,
 *      `context_docs/app_gotchas.md`, `context_docs/explorations/*.md`), or `test-plans/*.md`
 *      was modified AFTER the corresponding corpus `generatedAt` timestamp.
 *   4. Jira cache drift advisory: warns if `.context/jira-raw-cache.json` is older than 14 days.
 *
 * Usage:
 *   node scripts/verify/context-health-check.js [--json]
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../');

const REQUIRED_ARTIFACTS = [
  'jira-corpus.json',
  'docs-corpus.json',
  'code-corpus.json',
  'bm25-jira.json',
  'bm25-docs.json',
  'bm25-code.json',
  'jira.i8',
  'jira.i8.json',
  'docs.i8',
  'docs.i8.json',
  'code.i8',
  'code.i8.json',
  'graph-structural.json',
  'graph-tickets.json'
];

function newestMtimeMs(pathsList, rootDir, extRe = null) {
  let newest = { mtimeMs: 0, file: null };

  function scan(abs, rel) {
    if (!fs.existsSync(abs)) return;
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        if (rel === 'context_docs/explorations' && entry.name.toLowerCase() === 'readme.md') continue;
        scan(path.join(abs, entry.name), `${rel}/${entry.name}`);
      }
    } else if (st.isFile()) {
      if (extRe && !extRe.test(rel)) return;
      if (st.mtimeMs > newest.mtimeMs) {
        newest = { mtimeMs: st.mtimeMs, file: rel };
      }
    }
  }

  for (const p of pathsList) {
    scan(path.join(rootDir, p), p);
  }
  return newest;
}

function runContextHealthCheck(options = {}) {
  const start = Date.now();
  const rootDir = options.rootDir || REPO_ROOT;
  const ctxDir = path.join(rootDir, '.context');
  const errors = [];
  const warnings = [];
  const metrics = {};

  // 1. Artifact presence
  for (const file of REQUIRED_ARTIFACTS) {
    if (!fs.existsSync(path.join(ctxDir, file))) {
      errors.push({ check: 'ARTIFACT_PRESENT', file: `.context/${file}`, message: 'Missing required context artifact.' });
    }
  }

  if (errors.length > 0) {
    return {
      validator: 'context-health-check',
      passed: false,
      errorCount: errors.length,
      warningCount: warnings.length,
      errors,
      warnings,
      metrics,
      elapsedMs: Date.now() - start
    };
  }

  // 2. Corpus ↔ Vector alignment & ONNX provider integrity
  const modelCacheExists = fs.existsSync(path.join(ctxDir, '.model-cache', 'Xenova', 'bge-small-en-v1.5'));
  const corpora = {};
  for (const name of ['jira', 'docs', 'code']) {
    const corpus = JSON.parse(fs.readFileSync(path.join(ctxDir, `${name}-corpus.json`), 'utf-8'));
    const vecMeta = JSON.parse(fs.readFileSync(path.join(ctxDir, `${name}.i8.json`), 'utf-8'));
    corpora[name] = corpus;

    const chunkCount = (corpus.chunks || []).length;
    const vecCount = vecMeta.metadata?.vectorCount ?? (vecMeta.entries || []).length;
    const provider = vecMeta.metadata?.provider ?? vecMeta.provider ?? 'unknown';
    metrics[name] = {
      chunks: chunkCount,
      vectors: vecCount,
      provider,
      generatedAt: corpus.metadata?.generatedAt || null
    };

    if (chunkCount !== vecCount) {
      errors.push({
        check: 'VECTOR_COUNT_MATCH',
        file: `.context/${name}.i8.json`,
        message: `Vector count (${vecCount}) does not match corpus chunk count (${chunkCount}). Run \`npm run index:sync\`.`
      });
    }
    if (modelCacheExists && provider === 'hash-fallback') {
      errors.push({
        check: 'ONNX_PROVIDER_GUARD',
        file: `.context/${name}.i8.json`,
        message: `Vector store degraded to hash-fallback despite local ONNX cache being present!`
      });
    }
  }

  // 3. Freshness checks (allow 2s filesystem mtime tolerance)
  const SLACK_MS = 2000;

  const codeGenMs = Date.parse(corpora.code.metadata?.generatedAt || 0);
  const newestCode = newestMtimeMs(['pages', 'tests', 'fixtures', 'test-data', 'utils', 'api'], rootDir, /\.ts$/);
  if (newestCode.mtimeMs > codeGenMs + SLACK_MS) {
    errors.push({
      check: 'CODE_INDEX_FRESHNESS',
      file: newestCode.file,
      message: `Modified after code-corpus.json was built (${new Date(newestCode.mtimeMs).toISOString()} > ${corpora.code.metadata?.generatedAt}). Run \`npm run index:sync\`.`
    });
  }

  const docsGenMs = Date.parse(corpora.docs.metadata?.generatedAt || 0);
  const newestDoc = newestMtimeMs(
    [
      'context_docs/application_knowledge.md',
      'context_docs/app_gotchas.md',
      'context_docs/test_data_strategy.md',
      'context_docs/explorations'
    ],
    rootDir,
    /\.md$/
  );
  if (newestDoc.mtimeMs > docsGenMs + SLACK_MS) {
    errors.push({
      check: 'DOCS_INDEX_FRESHNESS',
      file: newestDoc.file,
      message: `Modified after docs-corpus.json was built. Run \`npm run index:sync\`.`
    });
  }

  const jiraGenMs = Date.parse(corpora.jira.metadata?.generatedAt || 0);
  const newestPlan = newestMtimeMs(['test-plans'], rootDir, /\.md$/);
  if (newestPlan.mtimeMs > jiraGenMs + SLACK_MS) {
    errors.push({
      check: 'TEST_PLAN_INDEX_FRESHNESS',
      file: newestPlan.file,
      message: `Modified after jira-corpus.json was built. Run \`npm run index:sync\`.`
    });
  }

  // 4. Graph freshness vs corpora
  const graphStructStat = fs.statSync(path.join(ctxDir, 'graph-structural.json'));
  if (graphStructStat.mtimeMs + SLACK_MS < newestCode.mtimeMs) {
    errors.push({
      check: 'GRAPH_FRESHNESS',
      file: '.context/graph-structural.json',
      message: `Structural graph is older than ${newestCode.file}. Run \`npm run index:sync\`.`
    });
  }

  // 5. Jira raw cache age advisory (>14 days)
  const jiraCachePath = path.join(ctxDir, 'jira-raw-cache.json');
  if (fs.existsSync(jiraCachePath)) {
    const ageDays = (Date.now() - fs.statSync(jiraCachePath).mtimeMs) / (1000 * 60 * 60 * 24);
    metrics.jiraCacheAgeDays = Math.round(ageDays * 10) / 10;
    if (ageDays > 14) {
      warnings.push({
        check: 'JIRA_CACHE_DRIFT',
        file: '.context/jira-raw-cache.json',
        message: `Jira cache is ${metrics.jiraCacheAgeDays} days old — consider refreshing via \`npm run index:jira\`.`
      });
    }
  }

  return {
    validator: 'context-health-check',
    passed: errors.length === 0,
    errorCount: errors.length,
    warningCount: warnings.length,
    errors,
    warnings,
    metrics,
    elapsedMs: Date.now() - start
  };
}

function main() {
  const json = process.argv.includes('--json');
  const result = runContextHealthCheck();

  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`\n🩺 Context Index Health Check — completed in ${result.elapsedMs}ms`);
    if (result.passed) {
      const m = result.metrics;
      console.log(
        `   ✅ PASS — 3 corpora + int8 vectors + partitioned graph synchronized & fresh ` +
        `(jira=${m.jira?.chunks}, docs=${m.docs?.chunks}, code=${m.code?.chunks}).`
      );
    } else {
      console.error(`   ❌ FAIL — Found ${result.errorCount} context health issue(s):`);
      for (const e of result.errors) {
        console.error(`      • [${e.check}] ${e.file} — ${e.message}`);
      }
    }
    for (const w of result.warnings) {
      console.warn(`   ⚠️  [${w.check}] ${w.file} — ${w.message}`);
    }
  }

  if (!result.passed) process.exit(1);
}

if (require.main === module) {
  main();
}

module.exports = { runContextHealthCheck };
