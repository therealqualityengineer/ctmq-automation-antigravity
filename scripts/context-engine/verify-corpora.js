/**
 * Phase 5.2 Verification Suite — 3-Corpus Chunking, Evidence Tiering & Secret Redaction
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { redactSecrets, createRedactionStats } = require('../verify/redact');
const { detectEvidenceTier, chunkMarkdownDoc } = require('./doc-chunker');
const { REQUIREMENT_INPUT_RULE } = require('./jira-chunker');
const { buildBm25Index, searchBm25 } = require('./bm25-index');
const { loadNamedCorpusAndIndex } = require('./query-corpus');

const REPO_ROOT = path.resolve(__dirname, '../../');

function runUnitTests() {
  console.log('🧪 Running Phase 5.2 Unit Invariants (Redaction, Evidence Tiers, Chunking)...');

  // 1. Secret redaction catches DB URLs, Render hooks, inline credentials, and tokens
  const stats = createRedactionStats();
  const sampleSecret = [
    'DB=postgresql://admin_user:SuperSecret99!@db.neon.tech/ctmq?sslmode=require',
    'Hook: https://api.render.com/deploy/srv-abc123?key=mySecretKey987',
    'submit credentials (`qaengineer` / `TestPass@99`)',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig',
    'JIRA_API_TOKEN=ATATT3xFfGF01234567890abcdefABCDEF'
  ].join('\n');

  const redacted = redactSecrets(sampleSecret, stats);
  assert(!redacted.includes('SuperSecret99!'), 'Must redact PostgreSQL password');
  assert(!redacted.includes('mySecretKey987'), 'Must redact Render deploy hook key');
  assert(!redacted.includes('TestPass@99'), 'Must redact inline slash credentials');
  assert(!redacted.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), 'Must redact Bearer token');
  assert(!redacted.includes('ATATT3xFfGF01234567890abcdefABCDEF'), 'Must redact Atlassian API token');
  assert(stats.totalRedactions >= 5, `Expected >= 5 redactions, got ${stats.totalRedactions}`);

  // 2. Evidence tiering detection & BM25 score weighting
  assert.strictEqual(detectEvidenceTier('Active Rule', 'Normal verified rule').evidenceWeight, 1.0);
  assert.strictEqual(detectEvidenceTier('Observed: Live Modal', 'Seen on staging').evidenceWeight, 0.75);
  assert.strictEqual(detectEvidenceTier('Needs Verification: Timeout', 'Check later').evidenceWeight, 0.6);
  assert.strictEqual(detectEvidenceTier('Refuted: Old Sidebar', 'No longer exists').evidenceWeight, 0.05);

  const tierChunks = [
    { id: 'd1', kind: 'domain_doc', name: 'Sidebar Rule', evidenceWeight: 0.05, text: 'Refuted: left sidebar navigation panel exists' },
    { id: 'd2', kind: 'domain_doc', name: 'Sidebar Rule Active', evidenceWeight: 1.0, text: 'Active: left sidebar navigation panel removed for full width' }
  ];
  const tierIdx = buildBm25Index(tierChunks, { corpusName: 'docs-test' });
  const tierRes = searchBm25(tierIdx, 'left sidebar navigation panel');
  assert.strictEqual(tierRes.results[0].id, 'd2', 'Active doc (1.0) must strongly outrank Refuted doc (0.05)');
  assert(tierRes.results[0].score > tierRes.results[1].score * 5, 'Refuted doc score must be heavily demoted');

  // 3. Markdown h1/h2/h3 chunking keeps accurate line numbers
  const md = [
    '# Title',
    '',
    '## Section One',
    'Some detailed rule about temps and certifications.',
    '',
    '### Subsection A',
    'Observed: specific dropdown behavior for active statuses.'
  ].join('\n');
  const mdChunks = chunkMarkdownDoc(md, 'context_docs/sample.md', 'domain_knowledge');
  assert.strictEqual(mdChunks.length, 2, 'Expected 2 sections from h2 and h3');
  assert.strictEqual(mdChunks[0].startLine, 3);
  assert.strictEqual(mdChunks[1].startLine, 6);
  assert.strictEqual(mdChunks[1].evidenceTier, 'Observed');
  assert.strictEqual(mdChunks[1].sectionPath, 'Title > Section One > Subsection A');

  console.log('✅ All Phase 5.2 unit invariants passed!\n');
}

function runReal3CorpusChecks() {
  console.log('📊 Running Real CTMQ 3-Corpus Verification...');

  // Corpus 3: Code Corpus v2 (now includes fixtures & utils + contentHash)
  const code = loadNamedCorpusAndIndex('code');
  const codeByKind = {};
  for (const c of code.corpusData.chunks) {
    assert(c.contentHash && c.contentHash.length === 16, `Code chunk ${c.id} missing contentHash`);
    codeByKind[c.kind] = (codeByKind[c.kind] || 0) + 1;
  }
  assert(codeByKind.fixture > 0, 'Code corpus v2 must index fixtures/customFixtures.ts');
  assert(codeByKind.util > 0, 'Code corpus v2 must index utils/*.ts');
  console.log(`   ✅ Corpus 3 (Code): ${code.corpusData.chunks.length} chunks`, codeByKind);

  // Corpus 2: Domain & Evidence Docs (with secret redaction check on app_gotchas.md)
  const docs = loadNamedCorpusAndIndex('docs');
  assert(docs.corpusData.chunks.length > 0, 'Docs corpus must contain chunks');
  const docsRaw = fs.readFileSync(path.join(REPO_ROOT, '.context', 'docs-corpus.json'), 'utf-8');
  const envPath = path.join(REPO_ROOT, '.env');
  if (fs.existsSync(envPath)) {
    const m = /^Staffing_PASSWORD\s*=\s*['"]?([^\r\n'"]+)/m.exec(fs.readFileSync(envPath, 'utf-8'));
    if (m && m[1] && m[1].length >= 6) {
      assert(!docsRaw.includes(m[1]), 'CRITICAL: Staging password must be redacted from docs-corpus.json!');
    }
  }
  if (docs.corpusData.metadata.redactions > 0) {
    assert(docsRaw.includes('[REDACTED'), 'Expected redaction placeholder in docs-corpus.json when redactions > 0');
  }
  const gotchaRes = searchBm25(docs.bm25Index, 'table loading skeleton tbody tr');
  assert(gotchaRes.results.length > 0, 'Docs BM25 must find Table Loading gotcha');
  console.log(`   ✅ Corpus 2 (Docs): ${docs.corpusData.chunks.length} chunks (redactions=${docs.corpusData.metadata.redactions})`);

  // Corpus 1: Jira Tickets + Test Plans + Manual Reports
  const jira = loadNamedCorpusAndIndex('jira');
  const jiraByKind = {};
  for (const c of jira.corpusData.chunks) {
    assert(c.contentHash && c.contentHash.length === 16, `Jira chunk ${c.id} missing contentHash`);
    jiraByKind[c.kind] = (jiraByKind[c.kind] || 0) + 1;
    if (c.kind === 'jira_ticket') {
      assert.strictEqual(c.requirementRule, REQUIREMENT_INPUT_RULE, 'Jira ticket chunk must carry REQUIREMENT INPUT rule');
    }
  }
  assert(jiraByKind.test_plan > 0, 'Jira corpus must index local test-plans/CTMQ-*.md');
  assert(jiraByKind.test_case > 0, 'Jira corpus must index individual TC-XX rows');
  assert(jiraByKind.manual_report > 0, 'Jira corpus must index manual QA reports');
  assert(jiraByKind.jira_ticket > 0, 'Jira corpus must contain imported CTMQ Jira tickets');

  const ticketSearch = searchBm25(jira.bm25Index, 'CTMQ-85');
  assert(ticketSearch.results.length > 0, 'Jira BM25 must find CTMQ-85');
  assert.strictEqual(jira.corpusData.chunks[ticketSearch.results[0].idx].ticketKey, 'CTMQ-85', 'Top hit for CTMQ-85 must belong to CTMQ-85');

  const reportsSearch = searchBm25(jira.bm25Index, 'Add Reports tab next to Client');
  assert(reportsSearch.results.length > 0, 'Jira BM25 must find CTMQ-88 Reports tab story');
  assert.strictEqual(jira.corpusData.chunks[reportsSearch.results[0].idx].ticketKey, 'CTMQ-88', 'Top hit must be CTMQ-88');

  console.log(`   ✅ Corpus 1 (Jira & Test Plans): ${jira.corpusData.chunks.length} chunks`, jiraByKind);
  console.log('\n✅ All Phase 5.2 Real CTMQ 3-Corpus verifications passed!');
}

runUnitTests();
runReal3CorpusChecks();
