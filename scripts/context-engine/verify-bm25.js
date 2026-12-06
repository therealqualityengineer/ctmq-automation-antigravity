const assert = require('assert');
const { tokenize, normalizePlural } = require('./tokenizer');
const { buildBm25Index, searchBm25 } = require('./bm25-index');
const { loadCorpusAndIndex, runLegacySearch } = require('./query-corpus');

function runUnitTests() {
  console.log('🧪 Running Tokenizer & BM25 Unit Invariants...');

  // 1. Jira ticket preservation (atomic: no noisy 'ctmq' or '85' leakage)
  const ticketTokens = tokenize('Verify CTMQ-85 and CTMQ-1042 navigation tabs');
  assert(ticketTokens.includes('ctmq-85'), 'Must preserve ticket key ctmq-85');
  assert(ticketTokens.includes('ctmq-1042'), 'Must preserve ticket key ctmq-1042');
  assert(!ticketTokens.includes('ctmq'), 'Must NOT leak generic "ctmq" from ticket key');
  assert(!ticketTokens.includes('85'), 'Must NOT leak bare number "85" from ticket key');

  // 2. API/UI route preservation
  const routeTokens = tokenize("await page.request.delete('/api/temps') and goto('/orders/long-term')");
  assert(routeTokens.includes('/api/temps'), 'Must preserve API route /api/temps');
  assert(routeTokens.includes('/orders/long-term'), 'Must preserve UI route /orders/long-term');

  // 3. camelCase & PascalCase splitting + exact symbol preservation
  const codeTokens = tokenize('class LongTermOrdersPage { async verifyMandatoryAsterisk() {} }');
  assert(codeTokens.includes('longtermorderspage'), 'Must keep full symbol longtermorderspage');
  assert(codeTokens.includes('long') && codeTokens.includes('term') && codeTokens.includes('order'), 'Must split PascalCase & normalize orders -> order');
  assert(codeTokens.includes('mandatory') && codeTokens.includes('asterisk'), 'Must split camelCase method name');

  // 4. Safe singularization without mangling technical words
  assert.strictEqual(normalizePlural('specialties'), 'specialty');
  assert.strictEqual(normalizePlural('certifications'), 'certification');
  assert.strictEqual(normalizePlural('statuses'), 'status');
  assert.strictEqual(normalizePlural('status'), 'status');
  assert.strictEqual(normalizePlural('class'), 'class');
  assert.strictEqual(normalizePlural('address'), 'address');
  assert.strictEqual(normalizePlural('orders'), 'order');
  assert.strictEqual(normalizePlural('pages'), 'page');

  // 5. BM25 IDF rarity + beyond-300-char body search + field boost + length fairness
  const filler = 'verify page click element button form input label '.repeat(30); // > 1000 chars
  const syntheticChunks = [
    { id: 'c1', kind: 'method', name: 'genericHelperOne', signature: 'genericHelperOne()', code: filler },
    { id: 'c2', kind: 'method', name: 'genericHelperTwo', signature: 'genericHelperTwo()', code: filler },
    { id: 'c3', kind: 'method', name: 'genericHelperThree', signature: 'genericHelperThree()', code: filler + ' deepSignalToken' },
    { id: 'c4', kind: 'method', name: 'verifyAsteriskColor', signature: 'verifyAsteriskColor()', code: 'expect(page.locator("asterisk")).toHaveCSS("color", "red")' },
    { id: 'c5', kind: 'method', name: 'longNoisyMethod', signature: 'longNoisyMethod()', code: filler + ' asterisk' }
  ];

  const idx = buildBm25Index(syntheticChunks);

  // Rarity check: 'page' appears in 4/5 docs; 'asterisk' appears in 2/5 docs -> IDF(asterisk) > IDF(page)
  const qRes = searchBm25(idx, 'page asterisk');
  assert(qRes.termIdfs.asterisk > qRes.termIdfs.page, 'Rare term (asterisk) must have higher IDF than common term (page)');

  // Focused name match (c4) must outrank huge noisy body match (c5)
  assert.strictEqual(qRes.results[0].id, 'c4', 'Focused name+body chunk c4 must outrank bloated chunk c5');

  // Beyond-300-char body check (c3 has deepSignalToken past char 1000)
  const deepRes = searchBm25(idx, 'deepSignalToken');
  assert.strictEqual(deepRes.results.length, 1, 'Must find term located past char 300');
  assert.strictEqual(deepRes.results[0].id, 'c3');

  console.log('✅ All 8 Tokenizer & BM25 unit invariants passed!\n');
}

function runRealCorpusChecks() {
  console.log('📊 Running Real CTMQ Corpus Benchmark (Old Keyword vs. New BM25)...');
  const { corpusData, bm25Index } = loadCorpusAndIndex();

  const queries = [
    { q: 'long term orders navigation tab', note: 'PascalCase/kebab-case + common words ("tab", "orders")' },
    { q: 'temp mandatory red asterisk', note: 'Rare term ("asterisk") vs common term ("temp")' },
    { q: 'CTMQ-85', note: 'Exact Jira ticket ID anchor preservation' },
    { q: 'certification specialty admin', note: 'Plural/singular normalization (specialties <-> specialty)' },
    { q: '/api/temps', note: 'API route anchor & deep code body (>300 chars)' },
    { q: 'status options', note: 'Safe handling of "status" without bad stemming' }
  ];

  for (const { q, note } of queries) {
    const legacyTop = runLegacySearch(corpusData, q, { kind: null, limit: 3 });
    const bm25Out = searchBm25(bm25Index, q, { kind: null, limit: 3 });

    const fmtLegacy = legacyTop[0]
      ? `[kw:${legacyTop[0].score}] ${legacyTop[0].chunk.kind}:${legacyTop[0].chunk.name} (${legacyTop[0].chunk.file})`
      : '(no match)';
    const topB = bm25Out.results[0];
    const fmtBm25 = topB
      ? `[bm25:${topB.score.toFixed(2)}] ${corpusData.chunks[topB.idx].kind}:${corpusData.chunks[topB.idx].name} (${corpusData.chunks[topB.idx].file})`
      : '(no match)';

    console.log(`\n🔎 Query: "${q}"  — ${note}`);
    console.log(`   IDF: ${bm25Out.queryTokens.map(t => `${t}=${bm25Out.termIdfs[t]}`).join(', ')}`);
    console.log(`   Old #1: ${fmtLegacy}`);
    console.log(`   New #1: ${fmtBm25}`);
    assert(bm25Out.results.length > 0, `BM25 must return matches for "${q}"`);
  }

  console.log('\n✅ Real CTMQ Corpus BM25 verification passed!');
}

runUnitTests();
runRealCorpusChecks();
