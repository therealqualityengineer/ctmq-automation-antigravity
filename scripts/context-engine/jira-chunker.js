/**
 * Corpus 1: Jira Tickets, Test Plans & Manual QA Reports Chunker (Phase 5.2)
 *
 * Dual-mode Jira ingestion:
 *   1. Atlassian MCP Cache Mode: merges Atlassian MCP `searchJiraIssuesUsingJql` JSON snapshots
 *      via `--import <path>` into `.context/jira-raw-cache.json` (with incremental watermark).
 *   2. Direct Jira Cloud REST API v3 Mode: when `JIRA_BASE_URL`, `JIRA_EMAIL`, and
 *      `JIRA_API_TOKEN` are set in `.env`, incrementally fetches updated CTMQ issues (`--since`).
 *
 * Always chunks local `test-plans/CTMQ-*.md` (overview + every `TC-XX` table row) and
 * `test-plans/CTMQ-*-manual-report.md` (live ground-truth findings), applies index-time
 * secret redaction, tags `contentHash` (SHA-256), and writes:
 *   - `.context/jira-corpus.json`
 *   - `.context/bm25-jira.json`
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { buildBm25Index, saveBm25Index } = require('./bm25-index');
const { inferModule } = require('./doc-chunker');
const { createRedactionStats, redactObject } = require('../verify/redact');

// Load `.env` silently if dotenv is installed
try {
  require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });
} catch {
  // Optional
}

const REPO_ROOT = path.resolve(__dirname, '../../');
const OUTPUT_DIR = path.join(REPO_ROOT, '.context');
const JIRA_CACHE_FILE = path.join(OUTPUT_DIR, 'jira-raw-cache.json');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'jira-corpus.json');
const BM25_OUTPUT_FILE = path.join(OUTPUT_DIR, 'bm25-jira.json');
const TEST_PLANS_DIR = path.join(REPO_ROOT, 'test-plans');

const REQUIREMENT_INPUT_RULE = 'Ticket text is REQUIREMENT INPUT, not proven runtime behavior.';

function computeContentHash(chunk) {
  const hash = crypto.createHash('sha256');
  hash.update(String(chunk.id || ''));
  hash.update('|');
  hash.update(String(chunk.status || ''));
  hash.update('|');
  hash.update(String(chunk.text || ''));
  return hash.digest('hex').slice(0, 16);
}

/**
 * Converts Jira ADF (Atlassian Document Format) nodes or strings into readable text.
 */
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).filter(Boolean).join('\n');
  if (typeof node === 'object') {
    if (node.type === 'text') return node.text || '';
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'inlineCard' && node.attrs?.url) return node.attrs.url;
    if (Array.isArray(node.content)) {
      const sep = ['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'tableRow', 'blockquote'].includes(node.type)
        ? '\n'
        : '';
      return node.content.map(adfToText).filter(Boolean).join(sep);
    }
  }
  return '';
}

/**
 * Normalizes a raw Jira issue (from Atlassian MCP or Jira REST API v3) into a compact cache entry.
 */
function normalizeRawIssue(issue) {
  if (!issue || !issue.key) return null;
  const f = issue.fields || {};

  const description = typeof f.description === 'string'
    ? f.description
    : adfToText(f.description);

  // Extract linked issue keys
  const linkedIssues = [];
  if (Array.isArray(f.issuelinks)) {
    for (const link of f.issuelinks) {
      if (link.inwardIssue?.key) linkedIssues.push(link.inwardIssue.key);
      if (link.outwardIssue?.key) linkedIssues.push(link.outwardIssue.key);
    }
  }

  // Extract comments text (latest 5 concise comments to keep chunks crisp)
  const rawComments = Array.isArray(f.comment?.comments)
    ? f.comment.comments
    : Array.isArray(f.comment)
      ? f.comment
      : [];
  const comments = rawComments
    .slice(-5)
    .map(c => {
      const body = typeof c.body === 'string' ? c.body : adfToText(c.body);
      return (body || '').trim();
    })
    .filter(Boolean);

  return {
    key: issue.key,
    id: issue.id || issue.key,
    summary: (f.summary || issue.summary || '').trim(),
    description: (description || '').trim(),
    issueType: f.issuetype?.name || issue.issueType || 'Story',
    status: f.status?.name || issue.status || 'Unknown',
    priority: f.priority?.name || issue.priority || null,
    labels: Array.isArray(f.labels) ? f.labels : [],
    parentKey: f.parent?.key || issue.parentKey || null,
    linkedIssues: Array.from(new Set(linkedIssues)),
    createdAt: f.created || issue.createdAt || null,
    updatedAt: f.updated || issue.updatedAt || null,
    comments
  };
}

/**
 * Loads existing `.context/jira-raw-cache.json` if present.
 */
function loadJiraCache() {
  if (!fs.existsSync(JIRA_CACHE_FILE)) {
    return {
      metadata: {
        project: 'CTMQ',
        lastSyncedAt: null,
        highWaterUpdated: null,
        source: 'none',
        issueCount: 0
      },
      issues: {}
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(JIRA_CACHE_FILE, 'utf-8'));
    if (parsed && parsed.issues && typeof parsed.issues === 'object') {
      return parsed;
    }
  } catch {
    // Fallback to empty cache
  }
  return {
    metadata: { project: 'CTMQ', lastSyncedAt: null, highWaterUpdated: null, source: 'none', issueCount: 0 },
    issues: {}
  };
}

/**
 * Merges an array of raw Jira issues into `.context/jira-raw-cache.json` (incremental upsert).
 */
function mergeIssuesIntoCache(rawIssues, sourceLabel = 'mcp-import') {
  const cache = loadJiraCache();
  let upserted = 0;

  for (const raw of rawIssues) {
    const norm = normalizeRawIssue(raw);
    if (!norm) continue;
    cache.issues[norm.key] = redactObject(norm);
    upserted++;
  }

  // Compute high-water updated timestamp for incremental `--since` syncs
  let maxUpdated = cache.metadata.highWaterUpdated || null;
  for (const issue of Object.values(cache.issues)) {
    if (issue.updatedAt && (!maxUpdated || issue.updatedAt > maxUpdated)) {
      maxUpdated = issue.updatedAt;
    }
  }

  cache.metadata = {
    project: process.env.JIRA_PROJECT_KEY || 'CTMQ',
    lastSyncedAt: new Date().toISOString(),
    highWaterUpdated: maxUpdated,
    source: sourceLabel,
    issueCount: Object.keys(cache.issues).length
  };

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }
  fs.writeFileSync(JIRA_CACHE_FILE, JSON.stringify(cache, null, 2), 'utf-8');
  return { cache, upserted };
}

/**
 * Extracts one or more raw Jira issues from any Atlassian MCP or REST JSON payload:
 *   - Array of issues (`[ { key, fields }, ... ]`)
 *   - Search response (`{ issues: [...] }` or `{ data: { issues: [...] } }`)
 *   - Single `getJiraIssue` response (`{ key, fields }` or `{ data: { key, fields } }`)
 */
function extractIssuesFromPayload(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.data?.issues)) return raw.data.issues;
  if (Array.isArray(raw?.issues)) return raw.issues;
  if (raw?.data?.key) return [raw.data];
  if (raw?.issue?.key) return [raw.issue];
  if (raw?.key) return [raw];
  return [];
}

/**
 * Imports issues from a JSON file (e.g., Atlassian MCP `searchJiraIssuesUsingJql` or `getJiraIssue` output).
 */
function importJiraSnapshot(snapshotPath) {
  const raw = JSON.parse(fs.readFileSync(snapshotPath, 'utf-8'));
  const issues = extractIssuesFromPayload(raw);
  return mergeIssuesIntoCache(issues, `import:${path.basename(snapshotPath)}`);
}

/**
 * Upserts one or more raw Jira issues from an inline JSON string (e.g. MCP single-ticket sync).
 */
function upsertJiraJsonString(jsonStr, sourceLabel = 'mcp-upsert') {
  const raw = JSON.parse(jsonStr);
  const issues = extractIssuesFromPayload(raw);
  return mergeIssuesIntoCache(issues, sourceLabel);
}

/**
 * Optional Direct Jira Cloud REST API v3 incremental fetcher (`--since` supported).
 * Runs only when `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN` exist in `.env`.
 */
async function fetchJiraRestIncremental(options = {}) {
  const baseUrl = (process.env.JIRA_BASE_URL || '').replace(/\/+$/, '');
  const email = process.env.JIRA_EMAIL || '';
  const apiToken = process.env.JIRA_API_TOKEN || '';
  const projectKey = process.env.JIRA_PROJECT_KEY || 'CTMQ';

  if (!baseUrl || !email || !apiToken) {
    return { fetched: 0, skippedReason: 'No JIRA_BASE_URL/JIRA_EMAIL/JIRA_API_TOKEN in .env (using local cache + test-plans)' };
  }

  const cache = loadJiraCache();
  const since = options.since || cache.metadata.highWaterUpdated;
  let jql = `project = ${projectKey}`;
  if (since) {
    // Jira JQL accepts "YYYY-MM-DD HH:mm"
    const formatted = String(since).slice(0, 16).replace('T', ' ');
    jql += ` AND updated >= "${formatted}"`;
  }
  jql += ' ORDER BY updated ASC';

  const authHeader = 'Basic ' + Buffer.from(`${email}:${apiToken}`).toString('base64');
  const fetchedIssues = [];
  let nextPageToken = undefined;

  while (true) {
    const body = {
      jql,
      maxResults: 100,
      fields: ['summary', 'description', 'issuetype', 'status', 'labels', 'parent', 'issuelinks', 'updated', 'created', 'priority', 'comment']
    };
    if (nextPageToken) body.nextPageToken = nextPageToken;

    const resp = await fetch(`${baseUrl}/rest/api/3/search/jql`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!resp.ok) {
      throw new Error(`Jira REST API error ${resp.status}: ${await resp.text()}`);
    }

    const data = await resp.json();
    if (Array.isArray(data.issues)) {
      fetchedIssues.push(...data.issues);
    }
    if (data.isLast || !data.nextPageToken) break;
    nextPageToken = data.nextPageToken;
  }

  mergeIssuesIntoCache(fetchedIssues, 'jira-rest-v3');
  return { fetched: fetchedIssues.length, jql };
}

/**
 * Converts cached Jira issues into Corpus 1 chunks with REQUIREMENT INPUT guardrail.
 */
function chunkJiraIssues(cache) {
  const chunks = [];
  const issues = Object.values(cache.issues || {}).sort((a, b) => a.key.localeCompare(b.key));

  for (const issue of issues) {
    const isSubtask = /sub-?task/i.test(issue.issueType || '');
    const kind = isSubtask ? 'jira_subtask' : 'jira_ticket';

    const sections = [
      `[${REQUIREMENT_INPUT_RULE}]`,
      `Ticket: ${issue.key} (${issue.issueType} | Status: ${issue.status})`,
      `Summary: ${issue.summary}`
    ];
    if (issue.parentKey) sections.push(`Parent: ${issue.parentKey}`);
    if (issue.labels.length > 0) sections.push(`Labels: ${issue.labels.join(', ')}`);
    if (issue.linkedIssues.length > 0) sections.push(`Linked Issues: ${issue.linkedIssues.join(', ')}`);
    if (issue.description) sections.push(`\nDescription:\n${issue.description}`);
    if (issue.comments && issue.comments.length > 0) {
      sections.push(`\nRecent Comments:\n${issue.comments.map((c, i) => `(${i + 1}) ${c}`).join('\n')}`);
    }

    const text = sections.join('\n');
    const moduleName = inferModule(`${issue.summary} ${issue.labels.join(' ')}`, issue.description);

    chunks.push({
      id: `jira#${issue.key}`,
      corpus: 'jira',
      file: `jira://${issue.key}`,
      kind,
      ticketKey: issue.key,
      parent: issue.parentKey || issue.issueType,
      name: `${issue.key}: ${issue.summary}`,
      issueType: issue.issueType,
      status: issue.status,
      priority: issue.priority,
      labels: issue.labels,
      linkedIssues: issue.linkedIssues,
      module: moduleName,
      updatedAt: issue.updatedAt,
      createdAt: issue.createdAt,
      requirementRule: REQUIREMENT_INPUT_RULE,
      startLine: 1,
      endLine: text.split('\n').length,
      signature: `[${issue.issueType} | ${issue.status}] ${issue.key}: ${issue.summary}`,
      text
    });
  }

  return chunks;
}

/**
 * Splits a Markdown table row into trimmed cell strings.
 */
function parseMarkdownRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map(cell => cell.trim());
}

/**
 * Parses `test-plans/CTMQ-*.md` into:
 *   1. A `test_plan` overview chunk (objectives, preconditions, automation assets)
 *   2. One `test_case` chunk per `TC-XX` row in the Test Scenarios table
 */
function chunkTestPlanFile(content, relPath) {
  const lines = content.split(/\r?\n/);
  const baseName = path.basename(relPath, '.md');
  const ticketMatch = baseName.match(/([A-Z]{2,10}-\d+)/i);
  const ticketKey = ticketMatch ? ticketMatch[1].toUpperCase() : baseName;

  const titleLine = lines.find(l => l.startsWith('# ')) || `# ${baseName}`;
  const title = titleLine.replace(/^#\s+/, '').trim();
  const statusMatch = content.match(/\*\*Status:\*\*\s*(.+)/i);
  const status = statusMatch ? statusMatch[1].trim() : 'Documented';
  const moduleName = inferModule(title, content.slice(0, 1500));

  const chunks = [];

  // Extract individual TC rows from any Markdown table containing TC-XX identifiers
  let tableHeader = null;
  const tcLinesSet = new Set();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    if (line.trim().startsWith('|') && line.includes('|')) {
      const cells = parseMarkdownRow(line);
      // Detect separator row `| :--- | :--- |`
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;

      // Detect header row (contains Scenario ID / TC ID)
      if (/^(scenario\s*id|tc\s*id|id)$/i.test(cells[0])) {
        tableHeader = cells;
        continue;
      }

      // Detect TC row (`TC-01`, `TC-1`, `TC01`, etc.)
      if (/^TC[-_]?\d+/i.test(cells[0])) {
        tcLinesSet.add(i);
        const tcId = cells[0].toUpperCase();
        const testType = cells[1] || 'Functional';
        const desc = cells[2] || cells[1] || tcId;
        const details = cells
          .map((val, idx) => `${tableHeader?.[idx] || `Col${idx + 1}`}: ${val.replace(/<br\s*\/?>/gi, '\n  ')}`)
          .join('\n');

        chunks.push({
          id: `${relPath}#${tcId}`,
          corpus: 'jira',
          file: relPath,
          kind: 'test_case',
          ticketKey,
          tcId,
          testType,
          parent: title,
          name: `${ticketKey} ${tcId}: ${desc}`,
          module: moduleName,
          status,
          startLine: lineNum,
          endLine: lineNum,
          signature: `[${ticketKey} | ${tcId} | ${testType}] ${desc}`,
          text: `${title}\n${details}`
        });
      }
    }
  }

  // Build test_plan overview chunk (non-TC-row sections: header, summary, preconditions, assets)
  const overviewLines = lines.filter((_, idx) => !tcLinesSet.has(idx));
  const overviewText = overviewLines.join('\n').trim();

  chunks.unshift({
    id: `${relPath}#overview`,
    corpus: 'jira',
    file: relPath,
    kind: 'test_plan',
    ticketKey,
    parent: ticketKey,
    name: title,
    module: moduleName,
    status,
    startLine: 1,
    endLine: lines.length,
    signature: `[Test Plan | ${ticketKey}] ${title}`,
    text: overviewText
  });

  return chunks;
}

/**
 * Parses `test-plans/CTMQ-*-manual-report.md` live Chrome verification reports.
 */
function chunkManualReportFile(content, relPath) {
  const lines = content.split(/\r?\n/);
  const baseName = path.basename(relPath, '.md');
  const ticketMatch = baseName.match(/([A-Z]{2,10}-\d+)/i);
  const ticketKey = ticketMatch ? ticketMatch[1].toUpperCase() : baseName;
  const titleLine = lines.find(l => l.startsWith('# ')) || `# Manual QA Report ${ticketKey}`;
  const title = titleLine.replace(/^#\s+/, '').trim();
  const verdictMatch = content.match(/\*\*Overall Verdict\*\*:\s*`?([A-Z]+)`?/i);
  const status = verdictMatch ? verdictMatch[1] : 'VERIFIED';
  const moduleName = inferModule(title, content.slice(0, 1500));

  return [
    {
      id: `${relPath}#report`,
      corpus: 'jira',
      file: relPath,
      kind: 'manual_report',
      ticketKey,
      parent: ticketKey,
      name: title,
      module: moduleName,
      status,
      evidenceTier: 'Observed',
      evidenceWeight: 0.75,
      startLine: 1,
      endLine: lines.length,
      signature: `[Manual QA ${status} | ${ticketKey}] ${title}`,
      text: content.trim()
    }
  ];
}

/**
 * Builds Corpus 1 (`.context/jira-corpus.json` + `.context/bm25-jira.json`).
 */
async function buildJiraCorpus(options = {}) {
  const silent = Boolean(options.silent);
  if (!silent) console.log('🎫 Starting Jira Tickets & Test Plans Chunker (Corpus 1)...');

  if (options.importPath) {
    const { upserted } = importJiraSnapshot(options.importPath);
    if (!silent) console.log(`📥 Imported ${upserted} Jira issues into ${path.relative(REPO_ROOT, JIRA_CACHE_FILE)}`);
  }

  if (options.upsertJson) {
    const { upserted } = upsertJiraJsonString(options.upsertJson, 'mcp-upsert');
    if (!silent) console.log(`📥 Upserted ${upserted} Jira issue(s) into ${path.relative(REPO_ROOT, JIRA_CACHE_FILE)}`);
  }

  if (options.fetchRest) {
    try {
      const restRes = await fetchJiraRestIncremental({ since: options.since });
      if (!silent) {
        if (restRes.skippedReason) {
          console.log(`ℹ️  Jira REST sync skipped: ${restRes.skippedReason}`);
        } else {
          console.log(`🌐 Jira REST sync fetched ${restRes.fetched} updated issues (${restRes.jql})`);
        }
      }
    } catch (err) {
      console.warn(`⚠️  Jira REST sync failed (continuing with local cache & test plans): ${err.message}`);
    }
  }

  const redactionStats = createRedactionStats();
  const allChunks = [];
  const stats = {
    jiraTickets: 0,
    jiraSubtasks: 0,
    testPlans: 0,
    testCases: 0,
    manualReports: 0,
    filesProcessed: 0
  };

  // 1. Cached Jira tickets (from MCP import or REST sync)
  const cache = loadJiraCache();
  const rawJiraChunks = chunkJiraIssues(cache);
  for (const raw of rawJiraChunks) {
    const chunk = redactObject(raw, redactionStats);
    chunk.contentHash = computeContentHash(chunk);
    if (chunk.kind === 'jira_ticket') stats.jiraTickets++;
    else stats.jiraSubtasks++;
    allChunks.push(chunk);
  }

  // 2. Local test-plans/CTMQ-*.md and CTMQ-*-manual-report.md
  if (fs.existsSync(TEST_PLANS_DIR)) {
    const mdFiles = fs.readdirSync(TEST_PLANS_DIR).filter(f => f.endsWith('.md')).sort();
    for (const file of mdFiles) {
      const absPath = path.join(TEST_PLANS_DIR, file);
      const relPath = path.relative(REPO_ROOT, absPath);
      const content = fs.readFileSync(absPath, 'utf-8');
      stats.filesProcessed++;

      const rawChunks = file.endsWith('-manual-report.md')
        ? chunkManualReportFile(content, relPath)
        : chunkTestPlanFile(content, relPath);

      for (const raw of rawChunks) {
        const chunk = redactObject(raw, redactionStats);
        chunk.contentHash = computeContentHash(chunk);
        if (chunk.kind === 'test_plan') stats.testPlans++;
        else if (chunk.kind === 'test_case') stats.testCases++;
        else if (chunk.kind === 'manual_report') stats.manualReports++;
        allChunks.push(chunk);
      }
    }
  }

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const corpus = {
    metadata: {
      corpusName: 'jira',
      generatedAt: new Date().toISOString(),
      generator: 'Jira & Test-Plan Chunker v1.0 (Phase 5.2)',
      jiraCacheSource: cache.metadata.source,
      jiraLastSyncedAt: cache.metadata.lastSyncedAt,
      jiraHighWaterUpdated: cache.metadata.highWaterUpdated,
      totalFilesScanned: stats.filesProcessed,
      totalChunks: allChunks.length,
      redactions: redactionStats.totalRedactions,
      requirementRule: REQUIREMENT_INPUT_RULE,
      stats
    },
    chunks: allChunks
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(corpus, null, 2), 'utf-8');

  const bm25Start = Date.now();
  const bm25Index = buildBm25Index(allChunks, {
    corpusName: 'jira',
    corpusGeneratedAt: corpus.metadata.generatedAt
  });
  saveBm25Index(bm25Index, BM25_OUTPUT_FILE);
  const bm25ElapsedMs = Date.now() - bm25Start;

  if (!silent) {
    console.log(`✅ Jira Corpus generated: ${path.relative(REPO_ROOT, OUTPUT_FILE)}`);
    console.log(`✅ Jira BM25F Index generated: ${path.relative(REPO_ROOT, BM25_OUTPUT_FILE)} (${bm25ElapsedMs}ms)`);
    console.log(`📊 Jira & Test-Plan Corpus Statistics:`);
    console.log(`   - Jira Tickets (Stories/Bugs): ${stats.jiraTickets} | Jira Subtasks: ${stats.jiraSubtasks}`);
    console.log(`   - Test Plans: ${stats.testPlans} | Individual TC Rows: ${stats.testCases} | Manual Reports: ${stats.manualReports}`);
    console.log(`   - Total Chunks: ${allChunks.length} | Redacted Secrets: ${redactionStats.totalRedactions}`);
    console.log(`   - BM25 Vocabulary: ${bm25Index.metadata.vocabSize} unique terms (avgDocLen: ${bm25Index.metadata.avgDocLength})`);
  }

  return { corpus, bm25Index };
}

function parseCliArgs(argv = process.argv.slice(2)) {
  const opts = { importPath: null, upsertJson: null, since: null, fetchRest: true };
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === '--import' || argv[i] === '--upsert-file') && argv[i + 1]) {
      opts.importPath = path.resolve(argv[i + 1]);
      i++;
    } else if (argv[i] === '--upsert-json' && argv[i + 1]) {
      opts.upsertJson = argv[i + 1];
      i++;
    } else if (argv[i] === '--since' && argv[i + 1]) {
      opts.since = argv[i + 1];
      i++;
    } else if (argv[i] === '--no-fetch') {
      opts.fetchRest = false;
    }
  }
  return opts;
}

if (require.main === module) {
  const opts = parseCliArgs();
  buildJiraCorpus(opts).catch(err => {
    console.error('❌ Jira Corpus build failed:', err);
    process.exit(1);
  });
}

module.exports = {
  REQUIREMENT_INPUT_RULE,
  normalizeRawIssue,
  importJiraSnapshot,
  mergeIssuesIntoCache,
  chunkTestPlanFile,
  chunkManualReportFile,
  buildJiraCorpus
};
