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
const CORPUS_FILE = path.join(REPO_ROOT, '.context', 'code-corpus.json');
const BM25_FILE = path.join(REPO_ROOT, '.context', 'bm25-code.json');

/**
 * Parses CLI arguments
 */
function parseArgs(argv = process.argv.slice(2)) {
  let kind = null;
  let limit = 15;
  let explain = false;
  let legacy = false;
  let compare = false;
  const queryTokens = [];

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--kind' && argv[i + 1]) {
      kind = argv[i + 1].toLowerCase();
      i++;
    } else if (argv[i] === '--limit' && argv[i + 1]) {
      limit = parseInt(argv[i + 1], 10) || 15;
      i++;
    } else if (argv[i] === '--explain') {
      explain = true;
    } else if (argv[i] === '--legacy') {
      legacy = true;
    } else if (argv[i] === '--compare') {
      compare = true;
    } else {
      queryTokens.push(argv[i]);
    }
  }

  return {
    query: queryTokens.join(' ').trim(),
    kind,
    limit,
    explain,
    legacy,
    compare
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
    chunk.code ? chunk.code.slice(0, 300) : ''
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
 * Loads code-corpus.json and ensures bm25-code.json is present & synchronized.
 */
function loadCorpusAndIndex() {
  if (!fs.existsSync(CORPUS_FILE)) {
    console.log('⚠️ Corpus file not found. Building AST code corpus & BM25 index first...');
    const { buildCodeCorpus } = require('./ast-chunker');
    buildCodeCorpus();
  }

  const corpusData = JSON.parse(fs.readFileSync(CORPUS_FILE, 'utf-8'));
  const expectedHash = computeCorpusHash(corpusData.chunks, corpusData.metadata?.generatedAt);

  let bm25Index = loadBm25Index(BM25_FILE, expectedHash);
  if (!bm25Index) {
    bm25Index = buildBm25Index(corpusData.chunks, {
      corpusName: 'code',
      corpusGeneratedAt: corpusData.metadata?.generatedAt
    });
    saveBm25Index(bm25Index, BM25_FILE);
  }

  return { corpusData, bm25Index };
}

function formatExplainLine(item) {
  if (!item.matchedTerms || item.matchedTerms.length === 0) return '';
  const parts = item.matchedTerms
    .slice(0, 6)
    .map(t => `${t.term}(idf=${t.idf}, +${t.contribution}, [${t.fields.join(',')}])`);
  const boostTag = item.exactNameBoost ? ' +exactName(+5.0)' : '';
  return `    ↳ Why: ${parts.join(' | ')}${boostTag}`;
}

function shortLabel(chunk) {
  if (chunk.kind === 'class') return `[class] ${chunk.name} (${chunk.file})`;
  if (chunk.kind === 'method') return `[method] ${chunk.parent}.${chunk.name} (${chunk.file}:${chunk.startLine})`;
  if (chunk.kind === 'data') return `[data] ${chunk.name} (${chunk.file}:${chunk.startLine})`;
  return `[test] "${chunk.name.slice(0, 52)}${chunk.name.length > 52 ? '…' : ''}" (${chunk.file}:${chunk.startLine})`;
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
 * Prevents Page Object classes (19 total) and Test Data exports (48 total) from
 * being starved out by 388 test specs, while only admitting strong BM25 hits
 * (score >= 45% of the #1 overall hit).
 */
function selectBalancedHits(allResults, limit) {
  if (allResults.length <= limit) return allResults;

  const topScore = allResults[0]?.score || 0;
  const minScore = topScore * 0.45;
  const quotas = { class: 3, data: 2, method: 4, test: 6 };

  const picked = [];
  const seen = new Set();

  // First pass: guarantee strong top hits per architectural layer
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

  // Second pass: fill any remaining slots by pure overall BM25 rank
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
 * Main query function
 */
function queryCorpus() {
  const args = parseArgs();
  const { query, kind, limit, explain, legacy, compare } = args;

  if (!query) {
    console.error(
      '❌ Error: Please provide a search query.\n' +
      'Usage: npm run corpus:query -- "<query>" [--kind class|method|data|test] [--limit <n>] [--explain] [--compare] [--legacy]'
    );
    process.exit(1);
  }

  const { corpusData, bm25Index } = loadCorpusAndIndex();

  if (compare) {
    printComparison(corpusData, bm25Index, args);
    return;
  }

  let scored = [];
  let modeLabel = 'BM25 Ranked Search';
  let bm25Meta = null;

  if (legacy) {
    modeLabel = 'Legacy Keyword Substring Search';
    scored = runLegacySearch(corpusData, query, { kind, limit });
  } else {
    // Retrieve wider pool when unfiltered so kind-balanced selection can surface
    // matching Page Objects & test-data alongside top methods and tests.
    const fetchLimit = kind ? limit : Math.max(limit * 4, 60);
    const bm25Out = searchBm25(bm25Index, query, { kind, limit: fetchLimit });
    bm25Meta = bm25Out;
    const finalResults = kind ? bm25Out.results.slice(0, limit) : selectBalancedHits(bm25Out.results, limit);
    scored = finalResults.map(r => ({
      chunk: corpusData.chunks[r.idx],
      score: r.score,
      matchedCount: r.matchedCount,
      totalQueryTerms: r.totalQueryTerms,
      exactNameBoost: r.exactNameBoost,
      matchedTerms: r.matchedTerms
    }));
  }

  if (scored.length === 0) {
    console.log(`🔍 No matches found in Code Corpus (${modeLabel}) for query: "${query}"`);
    return;
  }

  console.log(`\n🔍 Code Corpus Query Results [${modeLabel}] for: "${query}" (Found ${scored.length} matches)`);
  if (explain && bm25Meta) {
    const idfLine = bm25Meta.queryTokens
      .map(t => `${t}(idf=${bm25Meta.termIdfs[t] ?? 0})`)
      .join(', ');
    console.log(`📊 Query Tokens & Rarity (IDF): ${idfLine}`);
  }
  console.log('='.repeat(78));

  // Group by kind for clear agent comprehension (preserves BM25 rank order within each group)
  const classes = scored.filter(s => s.chunk.kind === 'class');
  const methods = scored.filter(s => s.chunk.kind === 'method');
  const dataExports = scored.filter(s => s.chunk.kind === 'data');
  const tests = scored.filter(s => s.chunk.kind === 'test');

  const scoreTag = s => (legacy ? `[kw:${s.score}]` : `[bm25:${s.score.toFixed(2)}]`);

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

  console.log(`\n💡 TIP: Do NOT read full files (#L1-end). Pass StartLine & EndLine from [Lstart-end] above when calling read_file.`);
  console.log('='.repeat(78) + '\n');
}

if (require.main === module) {
  queryCorpus();
}

module.exports = { queryCorpus, runLegacySearch, loadCorpusAndIndex };
