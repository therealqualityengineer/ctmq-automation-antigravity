/**
 * Corpus 2: Curated Domain & Evidence Docs Chunker (Phase 5.2)
 *
 * Chunks `context_docs/application_knowledge.md`, `context_docs/app_gotchas.md`,
 * `context_docs/test_data_strategy.md`, and any `context_docs/explorations/*.md`
 * by Markdown `h1`/`h2`/`h3` sections with exact line ranges, Evidence Tiering,
 * module inference, SHA-256 content hashes, and index-time secret redaction.
 *
 * Outputs:
 *   - `.context/docs-corpus.json`
 *   - `.context/bm25-docs.json`
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { buildBm25Index, saveBm25Index } = require('./bm25-index');
const { createRedactionStats, redactObject } = require('../verify/redact');

const REPO_ROOT = path.resolve(__dirname, '../../');
const OUTPUT_DIR = path.join(REPO_ROOT, '.context');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'docs-corpus.json');
const BM25_OUTPUT_FILE = path.join(OUTPUT_DIR, 'bm25-docs.json');

const EVIDENCE_TIERS = {
  Active: 1.0,
  Observed: 0.75,
  'Needs Verification': 0.6,
  Refuted: 0.05
};

const DOC_SOURCES = [
  { relPath: 'context_docs/application_knowledge.md', docType: 'domain_knowledge', defaultTier: 'Active' },
  { relPath: 'context_docs/app_gotchas.md', docType: 'gotcha', defaultTier: 'Active' },
  { relPath: 'context_docs/test_data_strategy.md', docType: 'test_data_strategy', defaultTier: 'Active' }
];

function computeContentHash(chunk) {
  const hash = crypto.createHash('sha256');
  hash.update(String(chunk.id || ''));
  hash.update('|');
  hash.update(String(chunk.evidenceTier || ''));
  hash.update('|');
  hash.update(String(chunk.text || ''));
  return hash.digest('hex').slice(0, 16);
}

/**
 * Infers the primary CTMQ domain module.
 * Prioritizes `primaryText` (title / heading / summary) before falling back to body text
 * so a Reports ticket mentioning "Long Term" in a nav list isn't misclassified as `long-term`.
 */
function matchModuleText(text) {
  const lower = (text || '').toLowerCase();
  if (/\breport(s)?\b|\/reports\b/.test(lower)) return 'reports';
  if (/\border[- ]?type(s)?\b|\/admin\/order-types/.test(lower)) return 'admin';
  if (/\b(status[- ]?option|certification|specialty|specialties|shift)(s)?\b|\/admin\/(?!users)/.test(lower)) return 'admin';
  if (/\buser[- ]?manager\b|\badd user\b|\buser detail\b|\/admin\/users|\/users\b/.test(lower)) return 'users';
  if (/\blong[- ]?term\b|\/long-term/.test(lower)) return 'long-term';
  if (/\border(s)?\b|\/orders\b|per diem/.test(lower)) return 'orders';
  if (/\btemp(s)?\b|\/temp/.test(lower)) return 'temps';
  if (/\bclient(s)?\b|\/client/.test(lower)) return 'clients';
  if (/\badmin\b/.test(lower)) return 'admin';
  if (/\blogin\b|\bauth\b|\bsession\b|\bcookie\b|\/login/.test(lower)) return 'auth';
  if (/\bnavigation\b|\bprimarynav\b|\bappshell\b|\bheader\b|\blayout\b/.test(lower)) return 'navigation';
  return null;
}

function inferModule(primaryText, fallbackText = '') {
  return matchModuleText(primaryText) || matchModuleText(fallbackText) || 'general';
}

/**
 * Detects Evidence Tier tags in section heading or body.
 * Order of precedence: Refuted > Needs Verification > Observed > Active (default).
 */
function detectEvidenceTier(heading, body, defaultTier = 'Active') {
  const combined = `${heading}\n${body.slice(0, 400)}`;
  if (/\bRefuted\s*:|\[Refuted\]/i.test(combined)) {
    return { evidenceTier: 'Refuted', evidenceWeight: EVIDENCE_TIERS.Refuted };
  }
  if (/\bNeeds Verification\s*:|\[Needs Verification\]|\bProjected\s*:|\[Projected\]/i.test(combined)) {
    return { evidenceTier: 'Needs Verification', evidenceWeight: EVIDENCE_TIERS['Needs Verification'] };
  }
  if (/\bVerified\s*:|\[Verified\]/i.test(combined)) {
    return { evidenceTier: 'Active', evidenceWeight: EVIDENCE_TIERS.Active };
  }
  if (/\bObserved\s*:|\[Observed\]/i.test(combined)) {
    return { evidenceTier: 'Observed', evidenceWeight: EVIDENCE_TIERS.Observed };
  }
  const tier = EVIDENCE_TIERS[defaultTier] ? defaultTier : 'Active';
  return { evidenceTier: tier, evidenceWeight: EVIDENCE_TIERS[tier] };
}

function slugify(str) {
  return (str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

/**
 * Splits a Markdown file into section chunks by `##` and `###` headings.
 * Keeps `h1 > h2 > h3` breadcrumbs and exact 1-based `[startLine, endLine]` ranges.
 */
function chunkMarkdownDoc(content, relPath, docType, defaultTier = 'Active') {
  const lines = content.split(/\r?\n/);
  const sections = [];

  let h1 = path.basename(relPath, '.md');
  let h2 = '';
  let current = null;

  function flush(endLine) {
    if (!current) return;
    const bodyText = current.lines.join('\n').trim();
    // Skip empty sections or pure horizontal rules
    const stripped = bodyText.replace(/^[-*_=\s#]+$/gm, '').trim();
    if (stripped.length >= 25) {
      sections.push({
        ...current,
        endLine,
        text: bodyText
      });
    }
    current = null;
  }

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const line = lines[i];
    const h1Match = /^#\s+(.+)$/.exec(line);
    const h2Match = /^##\s+(.+)$/.exec(line);
    const h3Match = /^###\s+(.+)$/.exec(line);

    if (h1Match) {
      flush(lineNum - 1);
      h1 = h1Match[1].trim();
      h2 = '';
      continue;
    }

    if (h2Match) {
      flush(lineNum - 1);
      h2 = h2Match[1].trim();
      current = {
        heading: h2,
        level: 2,
        sectionPath: `${h1} > ${h2}`,
        parent: h1,
        startLine: lineNum,
        lines: [line]
      };
      continue;
    }

    if (h3Match) {
      flush(lineNum - 1);
      const h3 = h3Match[1].trim();
      current = {
        heading: h3,
        level: 3,
        sectionPath: h2 ? `${h1} > ${h2} > ${h3}` : `${h1} > ${h3}`,
        parent: h2 || h1,
        startLine: lineNum,
        lines: [line]
      };
      continue;
    }

    if (current) {
      current.lines.push(line);
    }
  }

  flush(lines.length);

  // Convert sections into standardized Corpus 2 chunks
  const seenIds = new Map();
  return sections.map(sec => {
    const baseId = `${relPath}#${slugify(sec.heading) || `L${sec.startLine}`}`;
    const dupCount = seenIds.get(baseId) || 0;
    seenIds.set(baseId, dupCount + 1);
    const id = dupCount === 0 ? baseId : `${baseId}_${dupCount + 1}`;

    const { evidenceTier, evidenceWeight } = detectEvidenceTier(sec.heading, sec.text, defaultTier);
    const moduleName = inferModule(sec.heading, sec.text);

    return {
      id,
      corpus: 'docs',
      file: relPath,
      kind:
        docType === 'gotcha'
          ? 'gotcha'
          : docType === 'exploration'
            ? 'exploration'
            : docType === 'test_data_strategy'
              ? 'data_strategy'
              : 'domain_doc',
      docType,
      parent: sec.parent,
      name: sec.heading,
      heading: sec.heading,
      sectionPath: sec.sectionPath,
      module: moduleName,
      evidenceTier,
      evidenceWeight,
      startLine: sec.startLine,
      endLine: sec.endLine,
      signature: `[${evidenceTier}] ${sec.sectionPath}`,
      text: sec.text
    };
  });
}

/**
 * Discovers all Markdown docs for Corpus 2 (domain blueprint, gotchas, exploration reports).
 */
function discoverDocSources() {
  const sources = [];
  for (const src of DOC_SOURCES) {
    const abs = path.join(REPO_ROOT, src.relPath);
    if (fs.existsSync(abs)) {
      sources.push(src);
    }
  }

  const explorationsDir = path.join(REPO_ROOT, 'context_docs', 'explorations');
  if (fs.existsSync(explorationsDir)) {
    const files = fs
      .readdirSync(explorationsDir)
      .filter(f => f.endsWith('.md') && f.toLowerCase() !== 'readme.md')
      .sort();
    for (const file of files) {
      sources.push({
        relPath: path.join('context_docs', 'explorations', file),
        docType: 'exploration',
        defaultTier: 'Observed'
      });
    }
  }

  return sources;
}

/**
 * Builds Corpus 2 (`.context/docs-corpus.json` + `.context/bm25-docs.json`).
 */
function buildDocsCorpus(options = {}) {
  const silent = Boolean(options.silent);
  if (!silent) console.log('📚 Starting Domain & Evidence Docs Chunker (Corpus 2)...');

  const sources = discoverDocSources();
  const redactionStats = createRedactionStats();
  const allChunks = [];
  const stats = {
    filesProcessed: 0,
    domainDocs: 0,
    gotchas: 0,
    explorations: 0,
    byEvidenceTier: Object.create(null)
  };

  for (const src of sources) {
    const absPath = path.join(REPO_ROOT, src.relPath);
    const content = fs.readFileSync(absPath, 'utf-8');
    stats.filesProcessed++;

    const rawChunks = chunkMarkdownDoc(content, src.relPath, src.docType, src.defaultTier);
    for (const raw of rawChunks) {
      const chunk = redactObject(raw, redactionStats);
      chunk.contentHash = computeContentHash(chunk);

      if (chunk.kind === 'domain_doc') stats.domainDocs++;
      else if (chunk.kind === 'gotcha') stats.gotchas++;
      else if (chunk.kind === 'exploration') stats.explorations++;

      stats.byEvidenceTier[chunk.evidenceTier] = (stats.byEvidenceTier[chunk.evidenceTier] || 0) + 1;
      allChunks.push(chunk);
    }
  }

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const corpus = {
    metadata: {
      corpusName: 'docs',
      generatedAt: new Date().toISOString(),
      generator: 'Domain & Evidence Doc Chunker v1.0 (Phase 5.2)',
      totalFilesScanned: stats.filesProcessed,
      totalChunks: allChunks.length,
      redactions: redactionStats.totalRedactions,
      redactionByRule: redactionStats.byRule,
      evidenceWeights: EVIDENCE_TIERS,
      stats
    },
    chunks: allChunks
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(corpus, null, 2), 'utf-8');

  const bm25Start = Date.now();
  const bm25Index = buildBm25Index(allChunks, {
    corpusName: 'docs',
    corpusGeneratedAt: corpus.metadata.generatedAt
  });
  saveBm25Index(bm25Index, BM25_OUTPUT_FILE);
  const bm25ElapsedMs = Date.now() - bm25Start;

  if (!silent) {
    console.log(`✅ Docs Corpus generated: ${path.relative(REPO_ROOT, OUTPUT_FILE)}`);
    console.log(`✅ Docs BM25F Index generated: ${path.relative(REPO_ROOT, BM25_OUTPUT_FILE)} (${bm25ElapsedMs}ms)`);
    console.log(`📊 Docs Corpus Statistics:`);
    console.log(`   - Files Processed: ${stats.filesProcessed}`);
    console.log(`   - Domain Docs: ${stats.domainDocs} | Gotchas: ${stats.gotchas} | Explorations: ${stats.explorations}`);
    console.log(`   - Total Chunks: ${allChunks.length} | Redacted Secrets: ${redactionStats.totalRedactions}`);
    console.log(`   - BM25 Vocabulary: ${bm25Index.metadata.vocabSize} unique terms (avgDocLen: ${bm25Index.metadata.avgDocLength})`);
  }

  return { corpus, bm25Index };
}

if (require.main === module) {
  buildDocsCorpus();
}

module.exports = {
  EVIDENCE_TIERS,
  detectEvidenceTier,
  inferModule,
  chunkMarkdownDoc,
  buildDocsCorpus
};
