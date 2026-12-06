const fs = require('fs');
const path = require('path');
const {
  buildBm25Index,
  computeCorpusHash,
  searchBm25,
  saveBm25Index,
  loadBm25Index
} = require('./bm25-index');

const REPO_ROOT = path.resolve(__dirname, '../../');
const CONTEXT_DIR = path.join(REPO_ROOT, '.context');

const CORPUS_REGISTRY = {
  code: {
    label: 'Code Corpus',
    corpusFile: path.join(CONTEXT_DIR, 'code-corpus.json'),
    bm25File: path.join(CONTEXT_DIR, 'bm25-code.json'),
    build: () => require('./ast-chunker').buildCodeCorpus({ silent: true })
  },
  jira: {
    label: 'Jira & Test-Plan Corpus',
    corpusFile: path.join(CONTEXT_DIR, 'jira-corpus.json'),
    bm25File: path.join(CONTEXT_DIR, 'bm25-jira.json'),
    build: () => require('./jira-chunker').buildJiraCorpus({ silent: true, fetchRest: false })
  },
  docs: {
    label: 'Domain & Evidence Docs Corpus',
    corpusFile: path.join(CONTEXT_DIR, 'docs-corpus.json'),
    bm25File: path.join(CONTEXT_DIR, 'bm25-docs.json'),
    build: () => require('./doc-chunker').buildDocsCorpus({ silent: true })
  }
};

/**
 * Parses CLI arguments
 */
function parseArgs(argv = process.argv.slice(2)) {
  let corpus = 'code';
  let kind = null;
  let limit = 15;
  let explain = false;
  let legacy = false;
  let compare = false;
  let mode = 'bm25';
  let compareVector = false;
  const queryTokens = [];

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--corpus' && argv[i + 1]) {
      corpus = argv[i + 1].toLowerCase();
      i++;
    } else if (argv[i] === '--kind' && argv[i + 1]) {
      kind = argv[i + 1].toLowerCase();
      i++;
    } else if (argv[i] === '--limit' && argv[i + 1]) {
      limit = parseInt(argv[i + 1], 10) || 15;
      i++;
    } else if (argv[i] === '--mode' && argv[i + 1]) {
      mode = argv[i + 1].toLowerCase();
      i++;
    } else if (argv[i] === '--explain') {
      explain = true;
    } else if (argv[i] === '--legacy') {
      legacy = true;
    } else if (argv[i] === '--compare') {
      compare = true;
    } else if (argv[i] === '--compare-vector') {
      compareVector = true;
    } else {
      queryTokens.push(argv[i]);
    }
  }

  return {
    query: queryTokens.join(' ').trim(),
    corpus,
    kind,
    limit,
    explain,
    legacy,
    compare,
    mode,
    compareVector
  };
}

/**
 * Legacy substring keyword scorer (retained solely for --legacy / --compare benchmarking).
 */
function scoreChunkLegacy(chunk, tokens) {
  let score = 0;
  const searchableText = [
    chunk.name || '',
    chunk.signature || '',
    chunk.parent || '',
    chunk.file || '',
    Array.isArray(chunk.properties) ? chunk.properties.join(' ') : '',
    Array.isArray(chunk.locatorsDefined) ? chunk.locatorsDefined.join(' ') : '',
    Array.isArray(chunk.locatorsUsed) ? chunk.locatorsUsed.join(' ') : '',
    Array.isArray(chunk.fixtures) ? chunk.fixtures.join(' ') : '',
    chunk.code ? chunk.code.slice(0, 300) : (chunk.text ? chunk.text.slice(0, 300) : '')
  ].join(' ').toLowerCase();

  for (const token of tokens) {
    if (!token) continue;
    if (chunk.name && chunk.name.toLowerCase() === token) {
      score += 15;
    } else if (chunk.name && chunk.name.toLowerCase().includes(token)) {
      score += 8;
    }

    if (chunk.signature && chunk.signature.toLowerCase().includes(token)) {
      score += 6;
    }

    if (chunk.file && chunk.file.toLowerCase().includes(token)) {
      score += 4;
    }

    if (searchableText.includes(token)) {
      score += 2;
    }
  }

  return score;
}

function runLegacySearch(corpusData, query, { kind, limit }) {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  let filtered = corpusData.chunks;
  if (kind) {
    filtered = filtered.filter(c => c.kind === kind);
  }
  return filtered
    .map(chunk => ({ chunk, score: scoreChunkLegacy(chunk, tokens), matchedTerms: [] }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Loads a named corpus (`code`, `jira`, or `docs`) and ensures its BM25F index is fresh.
 */
function loadNamedCorpusAndIndex(corpusName = 'code') {
  const cfg = CORPUS_REGISTRY[corpusName];
  if (!cfg) {
    throw new Error(`Unknown corpus "${corpusName}". Expected one of: code, jira, docs, all.`);
  }

  if (!fs.existsSync(cfg.corpusFile)) {
    if (corpusName === 'code') {
      console.log('⚠️ Code corpus not found. Building AST code corpus & BM25 index first...');
      require('./ast-chunker').buildCodeCorpus({ silent: true });
    } else if (corpusName === 'docs') {
      console.log('⚠️ Docs corpus not found. Building Domain & Evidence Docs corpus first...');
      require('./doc-chunker').buildDocsCorpus({ silent: true });
    } else {
      throw new Error(
        `Jira corpus not found at ${path.relative(REPO_ROOT, cfg.corpusFile)}. Run \`npm run index:jira\` or \`npm run index:build\` first.`
      );
    }
  }

  const corpusData = JSON.parse(fs.readFileSync(cfg.corpusFile, 'utf-8'));
  const expectedHash = computeCorpusHash(corpusData.chunks, corpusData.metadata?.generatedAt);

  let bm25Index = loadBm25Index(cfg.bm25File, expectedHash);
  if (!bm25Index) {
    bm25Index = buildBm25Index(corpusData.chunks, {
      corpusName,
      corpusGeneratedAt: corpusData.metadata?.generatedAt
    });
    saveBm25Index(bm25Index, cfg.bm25File);
  }

  return { corpusName, label: cfg.label, corpusData, bm25Index };
}

/**
 * Backward-compatible loader for Corpus 3 (`code`).
 */
function loadCorpusAndIndex() {
  const { corpusData, bm25Index } = loadNamedCorpusAndIndex('code');
  return { corpusData, bm25Index };
}

function formatExplainLine(item) {
  if (!item.matchedTerms || item.matchedTerms.length === 0) return '';
  const parts = item.matchedTerms
    .slice(0, 6)
    .map(t => `${t.term}(idf=${t.idf}, +${t.contribution}, [${t.fields.join(',')}])`);
  const boostTag = item.exactNameBoost ? ' +exactName(+5.0)' : '';
  const tierTag =
    typeof item.evidenceWeight === 'number' && item.evidenceWeight !== 1.0
      ? ` ×evidence(${item.evidenceWeight})`
      : '';
  return `    ↳ Why: ${parts.join(' | ')}${boostTag}${tierTag}`;
}

function shortLabel(chunk) {
  if (chunk.kind === 'class') return `[class] ${chunk.name} (${chunk.file})`;
  if (chunk.kind === 'method') return `[method] ${chunk.parent}.${chunk.name} (${chunk.file}:${chunk.startLine})`;
  if (chunk.kind === 'data') return `[data] ${chunk.name} (${chunk.file}:${chunk.startLine})`;
  if (chunk.kind === 'fixture') return `[fixture] ${chunk.name} (${chunk.file}:${chunk.startLine})`;
  if (chunk.kind === 'util') return `[util] ${chunk.name} (${chunk.file}:${chunk.startLine})`;
  if (chunk.kind === 'jira_ticket' || chunk.kind === 'jira_subtask') {
    return `[${chunk.kind}] ${chunk.name.slice(0, 64)} (${chunk.status})`;
  }
  if (chunk.kind === 'test_plan' || chunk.kind === 'test_case' || chunk.kind === 'manual_report') {
    return `[${chunk.kind}] ${chunk.name.slice(0, 60)} (${chunk.file}:${chunk.startLine})`;
  }
  if (chunk.kind === 'domain_doc' || chunk.kind === 'gotcha' || chunk.kind === 'exploration') {
    return `[${chunk.kind}|${chunk.evidenceTier || 'Active'}] ${chunk.name.slice(0, 56)} (${chunk.file}:${chunk.startLine})`;
  }
  return `[test] "${(chunk.name || '').slice(0, 52)}${(chunk.name || '').length > 52 ? '…' : ''}" (${chunk.file}:${chunk.startLine})`;
}

/**
 * Prints side-by-side Old Keyword vs. New BM25 top hits for evaluation & learning.
 */
function printComparison(corpusData, bm25Index, { query, kind, limit }) {
  const topN = Math.min(limit, 10);
  const legacyHits = runLegacySearch(corpusData, query, { kind, limit: topN });
  const bm25Out = searchBm25(bm25Index, query, { kind, limit: topN });
  const bm25Hits = bm25Out.results.map(r => ({
    ...r,
    chunk: corpusData.chunks[r.idx]
  }));

  console.log(`\n⚖️  SIDE-BY-SIDE COMPARISON for: "${query}"${kind ? ` (--kind ${kind})` : ''}`);
  console.log(`    BM25 Tokens & IDF (higher IDF = rarer, more specific term):`);
  const idfSummary = bm25Out.queryTokens
    .map(t => `${t} (IDF ${bm25Out.termIdfs[t] ?? 0})`)
    .join(', ');
  console.log(`    ${idfSummary || '(none)'}`);
  console.log('='.repeat(90));

  console.log(`\n🅰️  OLD Keyword Substring Search (Top ${legacyHits.length}):`);
  if (legacyHits.length === 0) {
    console.log('   (no matches)');
  } else {
    legacyHits.forEach((h, i) => {
      console.log(`   ${String(i + 1).padStart(2)}. [kw:${String(h.score).padStart(2)}] ${shortLabel(h.chunk)}`);
    });
  }

  console.log(`\n🅱️  NEW BM25 Ranked Search (Top ${bm25Hits.length}):`);
  if (bm25Hits.length === 0) {
    console.log('   (no matches)');
  } else {
    bm25Hits.forEach((h, i) => {
      const topTerms = h.matchedTerms.slice(0, 4).map(t => `${t.term}:${t.contribution}`).join(', ');
      console.log(`   ${String(i + 1).padStart(2)}. [bm25:${h.score.toFixed(2).padStart(6)}] ${shortLabel(h.chunk)}`);
      console.log(`       matched ${h.matchedCount}/${h.totalQueryTerms} terms (${topTerms})`);
    });
  }
  console.log('='.repeat(90) + '\n');
}

/**
 * Kind-balanced top-K selector for unfiltered queries (--kind omitted).
 */
function selectBalancedHits(allResults, limit, corpusName = 'code') {
  if (allResults.length <= limit) return allResults;

  const topScore = allResults[0]?.score || 0;
  const minScore = topScore * 0.45;
  const quotas =
    corpusName === 'jira'
      ? { jira_ticket: 5, test_plan: 3, test_case: 4, manual_report: 2, jira_subtask: 1 }
      : corpusName === 'docs'
        ? { domain_doc: 8, gotcha: 5, exploration: 2 }
        : { class: 3, data: 2, fixture: 2, util: 2, method: 3, test: 5 };

  const picked = [];
  const seen = new Set();

  for (const [kindName, cap] of Object.entries(quotas)) {
    let count = 0;
    for (const hit of allResults) {
      if (picked.length >= limit || count >= cap) break;
      if (hit.kind === kindName && hit.score >= minScore && !seen.has(hit.id)) {
        picked.push(hit);
        seen.add(hit.id);
        count++;
      }
    }
  }

  for (const hit of allResults) {
    if (picked.length >= limit) break;
    if (!seen.has(hit.id)) {
      picked.push(hit);
      seen.add(hit.id);
    }
  }

  picked.sort((a, b) => b.score - a.score);
  return picked;
}

/**
 * Renders formatted results for a single corpus.
 */
function renderCorpusResults({ corpusName, label, scored, query, modeLabel, bm25Meta, explain, legacy, isVector }) {
  if (scored.length === 0) {
    console.log(`🔍 No matches found in ${label} (${modeLabel}) for query: "${query}"`);
    return;
  }

  console.log(`\n🔍 ${label} Query Results [${modeLabel}] for: "${query}" (Found ${scored.length} matches)`);
  if (explain && bm25Meta) {
    const idfLine = bm25Meta.queryTokens
      .map(t => `${t}(idf=${bm25Meta.termIdfs[t] ?? 0})`)
      .join(', ');
    console.log(`📊 Query Tokens & Rarity (IDF): ${idfLine}`);
  }
  console.log('='.repeat(78));

  const scoreTag = s =>
    legacy ? `[kw:${s.score}]` : isVector ? `[vec:${s.score.toFixed(3)}]` : `[bm25:${s.score.toFixed(2)}]`;

  if (corpusName === 'code') {
    const classes = scored.filter(s => s.chunk.kind === 'class');
    const methods = scored.filter(s => s.chunk.kind === 'method');
    const fixtures = scored.filter(s => s.chunk.kind === 'fixture');
    const utils = scored.filter(s => s.chunk.kind === 'util');
    const dataExports = scored.filter(s => s.chunk.kind === 'data');
    const tests = scored.filter(s => s.chunk.kind === 'test');

    if (classes.length > 0) {
      console.log('\n📦 PAGE OBJECT CLASSES (Full AST Outline — Use StartLine/EndLine for targeted reads):');
      classes.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (chunk.properties && chunk.properties.length > 0) {
          console.log(`    Properties (${chunk.properties.length}): ${chunk.properties.join(', ')}`);
        }
        if (chunk.methodsSummary && chunk.methodsSummary.length > 0) {
          const formattedMethods = chunk.methodsSummary
            .map(m => `${m.signature} [L${m.startLine}-${m.endLine}]`)
            .join('; ');
          console.log(`    All Methods (${chunk.methodsSummary.length}): ${formattedMethods}`);
        }
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (methods.length > 0) {
      console.log('\n⚙️ MATCHED METHODS (Line-Range Ready):');
      methods.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} [${chunk.parent}] ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (chunk.locatorsUsed && chunk.locatorsUsed.length > 0) {
          console.log(`    Locators: ${chunk.locatorsUsed.join(', ')}`);
        }
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (fixtures.length > 0) {
      console.log('\n🔌 CUSTOM FIXTURES (Line-Range Ready):');
      fixtures.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (utils.length > 0) {
      console.log('\n🛠️ UTILITIES & HELPERS (Line-Range Ready):');
      utils.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} [${chunk.parent}] ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (dataExports.length > 0) {
      console.log('\n🗂️ TEST DATA EXPORTS (Line-Range Ready):');
      dataExports.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (tests.length > 0) {
      console.log('\n🧪 EXISTING TEST SCENARIOS (Deduplication Check):');
      tests.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} [${chunk.parent}] "${chunk.name}"`);
        console.log(`    File: ${chunk.file}:${chunk.startLine}-${chunk.endLine} | Fixtures: ${chunk.fixtures?.join(', ') || 'none'}`);
        if (explain) console.log(formatExplainLine(item));
      });
    }
  } else if (corpusName === 'jira') {
    const tickets = scored.filter(s => s.chunk.kind === 'jira_ticket' || s.chunk.kind === 'jira_subtask');
    const plans = scored.filter(s => s.chunk.kind === 'test_plan');
    const cases = scored.filter(s => s.chunk.kind === 'test_case');
    const reports = scored.filter(s => s.chunk.kind === 'manual_report');

    if (tickets.length > 0) {
      console.log('\n🎫 JIRA TICKETS (⚠️ REQUIREMENT INPUT — not proven runtime behavior):');
      tickets.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} [module:${chunk.module}]`);
        if (chunk.linkedIssues && chunk.linkedIssues.length > 0) {
          console.log(`    Linked: ${chunk.linkedIssues.join(', ')}`);
        }
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (plans.length > 0) {
      console.log('\n📋 TEST PLANS:');
      plans.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (cases.length > 0) {
      console.log('\n✅ TEST PLAN SCENARIOS (TC Rows):');
      cases.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} (${chunk.file}:L${chunk.startLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (reports.length > 0) {
      console.log('\n🔎 MANUAL QA VERIFICATION REPORTS (Observed Live Behavior):');
      reports.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }
  } else if (corpusName === 'docs') {
    const domain = scored.filter(s => s.chunk.kind === 'domain_doc');
    const gotchas = scored.filter(s => s.chunk.kind === 'gotcha');
    const explorations = scored.filter(s => s.chunk.kind === 'exploration');

    if (domain.length > 0) {
      console.log('\n📖 DOMAIN KNOWLEDGE BLUEPRINT:');
      domain.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} [module:${chunk.module}] (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (gotchas.length > 0) {
      console.log('\n⚠️ APP GOTCHAS & RCA MEMORY:');
      gotchas.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} [module:${chunk.module}] (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }

    if (explorations.length > 0) {
      console.log('\n🧭 EXPLORATION REPORTS:');
      explorations.forEach(item => {
        const { chunk } = item;
        console.log(`  • ${scoreTag(item)} ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
        if (explain) console.log(formatExplainLine(item));
      });
    }
  }

  console.log(`\n💡 TIP: Do NOT read full files (#L1-end). Pass StartLine & EndLine from [Lstart-end] above when calling read_file.`);
  console.log('='.repeat(78) + '\n');
}

/**
 * Runs vector search or BM25-vs-Vector comparison (enabled once Phase 5.3 vector-store.js is installed).
 */
async function runVectorMode(corpusNames, args) {
  const vectorStorePath = path.join(__dirname, 'vector-store.js');
  if (!fs.existsSync(vectorStorePath)) {
    console.error('❌ Vector store is not installed yet (Phase 5.3).');
    process.exit(1);
  }
  const { searchVectorCorpus } = require('./vector-store');

  for (const name of corpusNames) {
    const { label, corpusData, bm25Index } = loadNamedCorpusAndIndex(name);
    const vecOut = await searchVectorCorpus(name, corpusData, args.query, {
      kind: args.kind,
      limit: args.limit
    });

    if (args.compareVector) {
      const topN = Math.min(args.limit, 8);
      const bm25Out = searchBm25(bm25Index, args.query, { kind: args.kind, limit: topN });
      console.log(`\n⚖️  BM25F vs. LOCAL int8 VECTOR COMPARISON [${label}] for: "${args.query}"`);
      console.log(`    Vector Provider: ${vecOut.provider} (${vecOut.dims}d int8)`);
      console.log('='.repeat(90));
      console.log(`\n🅰️  BM25F Lexical Search (Top ${bm25Out.results.length}):`);
      if (bm25Out.results.length === 0) {
        console.log('   (no exact word matches)');
      } else {
        bm25Out.results.forEach((h, i) => {
          console.log(`   ${String(i + 1).padStart(2)}. [bm25:${h.score.toFixed(2).padStart(6)}] ${shortLabel(corpusData.chunks[h.idx])}`);
        });
      }
      console.log(`\n🅱️  Local int8 Vector Semantic Search (Top ${Math.min(vecOut.results.length, topN)}):`);
      vecOut.results.slice(0, topN).forEach((h, i) => {
        console.log(`   ${String(i + 1).padStart(2)}. [vec:${h.score.toFixed(3).padStart(6)}] ${shortLabel(h.chunk)}`);
      });
      console.log('='.repeat(90) + '\n');
    } else {
      renderCorpusResults({
        corpusName: name,
        label,
        scored: vecOut.results,
        query: args.query,
        modeLabel: `Local int8 Vector Search (${vecOut.provider})`,
        bm25Meta: null,
        explain: args.explain,
        legacy: false,
        isVector: true
      });
    }
  }
}

/**
 * Main query function
 */
async function queryCorpus() {
  const args = parseArgs();
  const { query, corpus, kind, limit, explain, legacy, compare, mode, compareVector } = args;

  if (!query) {
    console.error(
      '❌ Error: Please provide a search query.\n' +
      'Usage: npm run corpus:query -- "<query>" [--corpus code|jira|docs|all] [--kind <kind>] [--limit <n>] [--mode bm25|vector] [--explain] [--compare] [--compare-vector] [--legacy]'
    );
    process.exit(1);
  }

  const corpusNames = corpus === 'all' ? ['jira', 'docs', 'code'] : [corpus];

  if (mode === 'vector' || compareVector) {
    await runVectorMode(corpusNames, args);
    return;
  }

  for (const name of corpusNames) {
    const { label, corpusData, bm25Index } = loadNamedCorpusAndIndex(name);

    if (compare) {
      printComparison(corpusData, bm25Index, args);
      continue;
    }

    let scored = [];
    let modeLabel = 'BM25F Ranked Search';
    let bm25Meta = null;

    if (legacy) {
      modeLabel = 'Legacy Keyword Substring Search';
      scored = runLegacySearch(corpusData, query, { kind, limit });
    } else {
      const fetchLimit = kind ? limit : Math.max(limit * 4, 60);
      const bm25Out = searchBm25(bm25Index, query, { kind, limit: fetchLimit });
      bm25Meta = bm25Out;
      const finalResults = kind
        ? bm25Out.results.slice(0, limit)
        : selectBalancedHits(bm25Out.results, limit, name);
      scored = finalResults.map(r => ({
        chunk: corpusData.chunks[r.idx],
        score: r.score,
        evidenceWeight: r.evidenceWeight,
        matchedCount: r.matchedCount,
        totalQueryTerms: r.totalQueryTerms,
        exactNameBoost: r.exactNameBoost,
        matchedTerms: r.matchedTerms
      }));
    }

    renderCorpusResults({
      corpusName: name,
      label,
      scored,
      query,
      modeLabel,
      bm25Meta,
      explain,
      legacy,
      isVector: false
    });
  }
}

if (require.main === module) {
  queryCorpus().catch(err => {
    console.error('❌ Query failed:', err.message);
    process.exit(1);
  });
}

module.exports = { queryCorpus, runLegacySearch, loadCorpusAndIndex, loadNamedCorpusAndIndex };
