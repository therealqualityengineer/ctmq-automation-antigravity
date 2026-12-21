#!/usr/bin/env node
/**
 * Deterministic Repository & Knowledge Analytics CLI (`scripts/context-engine/repo-analytics.js`)
 *
 * Complements Hybrid RAG (`rag:query --scope general`) for exact aggregate, inventory,
 * exhaustive-filtering, coverage, dependency, and reliability questions that Top-K vector
 * retrieval cannot accurately answer (e.g., "how many tests do we have?", "which tests are
 * negative?", "what specs use OrdersPage?", "which tickets lack automated specs?").
 *
 * Reads ONLY pre-indexed `.context/` artifacts + spec tag headers (strictly read-only,
 * zero network calls, <100ms).
 *
 * Usage:
 *   npm run repo:query -- summary [--json]
 *   npm run repo:query -- tests [--module <mod>] [--tag <@tag>] [--negative|--positive]
 *                               [--filter <text|/re/>] [--fixture <name>] [--spec <substr>]
 *                               [--count-only] [--limit <N>] [--json]
 *   npm run repo:query -- ticket <CTMQ-XX> [--json]
 *   npm run repo:query -- uses <OrdersPage|apiSeeder|file> [--json]
 *   npm run repo:query -- coverage [--missing-only] [--json]
 *   npm run repo:query -- flaky [--limit <N>] [--json]
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../');
const CTX_DIR = path.join(REPO_ROOT, '.context');

const NEGATIVE_TITLE_PATTERNS = [
  { label: 'invalid', re: /\binvalid\b/i },
  { label: 'missing/empty', re: /\b(missing|empty|blank|omitted|without|no\s+\w+\s+found|no\s+matches|no\s+records)\b/i },
  { label: 'required/mandatory', re: /\b(required|mandatory|must\s+be\s+filled|cannot\s+be\s+empty)\b/i },
  { label: 'error/failure', re: /\b(error|fail(?:s|ed|ure)?|reject(?:s|ed)?|server\s+error|500)\b/i },
  { label: 'duplicate/conflict', re: /\b(duplicate|already\s+(?:in\s+use|exists?)|conflict|409|protected|cannot\s+delete|prevent(?:s|ed)?\s+delet)\b/i },
  { label: 'blocked/prevented', re: /\b(block(?:s|ed)?|prevent(?:s|ed)?|disallow(?:s|ed)?|cannot|unable|denied|forbid(?:den)?|lockout|guard)\b/i },
  { label: 'auth/unauthenticated', re: /\b(unauthenticated|unauthorized|wrong\s+password|incorrect\s+(?:password|credentials|email)|invalid\s+credentials|401|403)\b/i },
  { label: 'inactive/excluded', re: /\b(inactive|exclud(?:ed|es|ing|s)|exclusions?|non-?existent|not\s+found|404)\b/i },
  { label: 'boundary/validation', re: /\b(validation|negative|boundary|exceed(?:s|ing)?|too\s+(?:long|short)|malformed|whitespace|special[- ]char|400|422)\b/i }
];

const NEGATIVE_CODE_PATTERNS = [
  { label: 'http-4xx/5xx', re: /(?:toBe|toEqual|status\s*[:=]\s*)\(?\s*(400|401|403|404|409|422|500)\b/ },
  { label: 'error-assertion', re: /\b(errorBanner|errorMessage|serverError|validationMessage|duplicateError|emailDuplicateError|role="alert"|getByRole\('alert'\))/i }
];

function readJsonSafe(filename, fallback = null) {
  const full = path.join(CTX_DIR, filename);
  if (!fs.existsSync(full)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch {
    return fallback;
  }
}

function readJsonlSafe(filename) {
  const full = path.join(CTX_DIR, filename);
  if (!fs.existsSync(full)) return [];
  try {
    return fs
      .readFileSync(full, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function getModuleFromFile(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/');
  const m = norm.match(/^tests\/([^/]+)\//);
  return m ? m[1] : 'other';
}

function extractTagsFromText(text) {
  return Array.from(new Set(String(text || '').match(/@[A-Za-z0-9:_-]+/g) || []));
}

/**
 * Extracts file-level tags (e.g. from test.describe(..., { tag: ['@smoke', '@module:orders'] }))
 * cached per spec file.
 */
function buildSpecTagCache(testChunks) {
  const cache = new Map();
  const uniqueFiles = new Set(testChunks.map(c => c.file).filter(Boolean));
  for (const relFile of uniqueFiles) {
    const abs = path.join(REPO_ROOT, relFile);
    let fileTags = [];
    if (fs.existsSync(abs)) {
      try {
        const src = fs.readFileSync(abs, 'utf8');
        // Extract describe-level tags and file header tags (before first individual test() block or inside tag:[...])
        const tagArrayMatches = src.match(/tag\s*:\s*(?:\[[^\]]*\]|['"][^'"]+['"])/g) || [];
        const headerSlice = src.slice(0, Math.min(src.length, 1500));
        const tagSet = new Set([
          ...extractTagsFromText(tagArrayMatches.join(' ')),
          ...extractTagsFromText(headerSlice)
        ]);
        fileTags = Array.from(tagSet);
      } catch {
        fileTags = [];
      }
    }
    cache.set(relFile, fileTags);
  }
  return cache;
}

function classifyTestNegativity(chunk) {
  const titleHay = `${chunk.name || ''}`;
  const parentHay = `${chunk.parent || ''}`;
  const reasons = [];

  for (const p of NEGATIVE_TITLE_PATTERNS) {
    if (p.re.test(titleHay)) reasons.push(`title:${p.label}`);
  }
  if (/\b(mandatory\s+fields|negative|validation\s+errors?)\b/i.test(parentHay) && reasons.length === 0) {
    reasons.push('suite:validation');
  }

  const code = chunk.code || '';
  for (const p of NEGATIVE_CODE_PATTERNS) {
    if (p.re.test(code)) reasons.push(`code:${p.label}`);
  }

  return {
    isNegative: reasons.length > 0,
    reasons: Array.from(new Set(reasons))
  };
}

function loadContextData() {
  const codeCorpus = readJsonSafe('code-corpus.json', { metadata: {}, chunks: [] });
  const jiraCorpus = readJsonSafe('jira-corpus.json', { metadata: {}, chunks: [] });
  const docsCorpus = readJsonSafe('docs-corpus.json', { metadata: {}, chunks: [] });
  const sGraph = readJsonSafe('graph-structural.json', { metadata: {}, nodes: {}, edges: [], adjacency: {}, reverseAdjacency: {} });
  const tGraph = readJsonSafe('graph-tickets.json', { metadata: {}, nodes: {}, edges: [], adjacency: {}, reverseAdjacency: {} });
  const experience = readJsonlSafe('experience-store.jsonl');
  const bandit = readJsonlSafe('selector-bandit.jsonl');
  return { codeCorpus, jiraCorpus, docsCorpus, sGraph, tGraph, experience, bandit };
}

function buildEnrichedTests(codeCorpus) {
  const testChunks = (codeCorpus.chunks || []).filter(c => c.kind === 'test');
  const specTagCache = buildSpecTagCache(testChunks);

  return testChunks.map(c => {
    const mod = getModuleFromFile(c.file);
    const ownTags = extractTagsFromText(`${c.parent || ''} ${c.name || ''} ${c.code || ''}`);
    const fileTags = specTagCache.get(c.file) || [];
    const tags = Array.from(new Set([...fileTags, ...ownTags])).sort();
    const neg = classifyTestNegativity(c);

    return {
      id: c.id,
      name: c.name,
      parent: c.parent || '',
      file: c.file,
      module: mod,
      startLine: c.startLine,
      endLine: c.endLine,
      fixtures: c.fixtures || [],
      tags,
      isNegative: neg.isNegative,
      negativeReasons: neg.reasons,
      code: c.code || ''
    };
  });
}

function runSummary(data) {
  const codeChunks = data.codeCorpus.chunks || [];
  const jiraChunks = data.jiraCorpus.chunks || [];
  const docsChunks = data.docsCorpus.chunks || [];
  const tests = buildEnrichedTests(data.codeCorpus);

  const specs = new Set(tests.map(t => t.file));
  const byModule = {};
  const tagCounts = {};
  let negativeCount = 0;

  for (const t of tests) {
    if (!byModule[t.module]) byModule[t.module] = { specs: new Set(), tests: 0, negative: 0 };
    byModule[t.module].specs.add(t.file);
    byModule[t.module].tests++;
    if (t.isNegative) {
      byModule[t.module].negative++;
      negativeCount++;
    }
    for (const tag of t.tags) {
      tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    }
  }

  const moduleBreakdown = Object.entries(byModule)
    .map(([mod, info]) => ({
      module: mod,
      specs: info.specs.size,
      tests: info.tests,
      negativeTests: info.negative,
      positiveTests: info.tests - info.negative
    }))
    .sort((a, b) => b.tests - a.tests);

  const countByKind = chunks => {
    const out = {};
    for (const c of chunks) out[c.kind] = (out[c.kind] || 0) + 1;
    return out;
  };

  const codeKinds = countByKind(codeChunks);
  const jiraKinds = countByKind(jiraChunks);
  const docsKinds = countByKind(docsChunks);

  // Experience & Bandit summary
  const expWins = data.experience.filter(e => e.kind === 'win').length;
  const expFails = data.experience.filter(e => e.kind !== 'win').length;
  const selectorStats = aggregateBandit(data.bandit);

  const topTags = Object.entries(tagCounts)
    .filter(([k]) => !k.startsWith('@CTMQ-'))
    .sort((a, b) => b[1] - a[1]);

  const ticketTags = Object.keys(tagCounts).filter(k => k.startsWith('@CTMQ-')).sort();

  return {
    generatedAt: {
      code: data.codeCorpus.metadata?.generatedAt || null,
      jira: data.jiraCorpus.metadata?.generatedAt || null,
      docs: data.docsCorpus.metadata?.generatedAt || null
    },
    automation: {
      totalSpecs: specs.size,
      totalTests: tests.length,
      negativeTests: negativeCount,
      positiveTests: tests.length - negativeCount,
      pageObjectClasses: codeKinds.class || 0,
      pageObjectMethods: codeKinds.method || 0,
      fixtures: codeKinds.fixture || 0,
      testDataChunks: codeKinds.data || 0,
      utilityChunks: codeKinds.util || 0,
      moduleBreakdown
    },
    knowledge: {
      totalChunks: codeChunks.length + jiraChunks.length + docsChunks.length,
      codeChunks: codeChunks.length,
      jiraChunks: jiraChunks.length,
      docsChunks: docsChunks.length,
      jiraTickets: jiraKinds.jira_ticket || 0,
      jiraSubtasks: jiraKinds.jira_subtask || 0,
      testPlans: jiraKinds.test_plan || 0,
      testPlanCases: jiraKinds.test_case || 0,
      manualReports: jiraKinds.manual_report || 0,
      domainDocs: docsKinds.domain_doc || 0,
      gotchas: docsKinds.gotcha || 0,
      dataStrategyDocs: docsKinds.data_strategy || 0,
      explorations: docsKinds.exploration || 0
    },
    graphs: {
      structuralNodes: Object.keys(data.sGraph.nodes || {}).length,
      structuralEdges: (data.sGraph.edges || []).length,
      ticketNodes: Object.keys(data.tGraph.nodes || {}).length,
      ticketEdges: (data.tGraph.edges || []).length
    },
    tags: {
      frameworkTags: Object.fromEntries(topTags),
      taggedTicketsCount: ticketTags.length
    },
    learning: {
      experienceEvents: data.experience.length,
      experienceWins: expWins,
      experienceFailures: expFails,
      trackedSelectors: selectorStats.length,
      fragileSelectors: selectorStats.filter(s => s.failures > 0).length
    }
  };
}

function runTestsQuery(data, opts) {
  const allTests = buildEnrichedTests(data.codeCorpus);
  let filtered = allTests;

  if (opts.module) {
    const mLow = opts.module.toLowerCase();
    filtered = filtered.filter(
      t =>
        t.module.toLowerCase() === mLow ||
        t.tags.some(tag => tag.toLowerCase() === `@module:${mLow}`)
    );
  }

  if (opts.tag) {
    const want = opts.tag.startsWith('@') ? opts.tag.toLowerCase() : `@${opts.tag.toLowerCase()}`;
    filtered = filtered.filter(t => t.tags.some(tag => tag.toLowerCase() === want));
  }

  if (opts.fixture) {
    const fxLow = opts.fixture.toLowerCase();
    filtered = filtered.filter(t => t.fixtures.some(f => f.toLowerCase().includes(fxLow)));
  }

  if (opts.spec) {
    const spLow = opts.spec.toLowerCase();
    filtered = filtered.filter(t => t.file.toLowerCase().includes(spLow));
  }

  if (opts.negative) {
    filtered = filtered.filter(t => t.isNegative);
  } else if (opts.positive) {
    filtered = filtered.filter(t => !t.isNegative);
  }

  if (opts.filter) {
    let re = null;
    const slashMatch = opts.filter.match(/^\/(.+)\/([gimsuy]*)$/);
    if (slashMatch) {
      re = new RegExp(slashMatch[1], slashMatch[2] || 'i');
    } else {
      const escaped = opts.filter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      re = new RegExp(escaped, 'i');
    }
    filtered = filtered.filter(t => {
      const hay = `${t.name}\n${t.parent}\n${t.file}\n${t.tags.join(' ')}\n${t.fixtures.join(' ')}\n${t.code}`;
      return re.test(hay);
    });
  }

  const byModule = {};
  const bySpec = {};
  for (const t of filtered) {
    byModule[t.module] = (byModule[t.module] || 0) + 1;
    bySpec[t.file] = (bySpec[t.file] || 0) + 1;
  }

  const returned = opts.limit ? filtered.slice(0, opts.limit) : filtered;
  return {
    totalInRepo: allTests.length,
    matchedCount: filtered.length,
    matchedSpecs: Object.keys(bySpec).length,
    filtersApplied: {
      module: opts.module || null,
      tag: opts.tag || null,
      fixture: opts.fixture || null,
      spec: opts.spec || null,
      negative: Boolean(opts.negative),
      positive: Boolean(opts.positive),
      filter: opts.filter || null
    },
    byModule,
    bySpec,
    tests: opts.countOnly
      ? []
      : returned.map(({ code, ...rest }) => rest)
  };
}

function runTicketQuery(data, ticketKeyRaw) {
  const key = String(ticketKeyRaw || '').toUpperCase().trim();
  const jiraMatches = (data.jiraCorpus.chunks || []).filter(
    c => (c.ticketKey || '').toUpperCase() === key
  );

  const ticketNode = data.tGraph.nodes?.[`ticket:${key}`] || null;
  const linkedSpecFiles = new Set();
  const linkedNodes = [];

  for (const edge of data.tGraph.adjacency?.[`ticket:${key}`] || []) {
    const target = data.tGraph.nodes?.[edge.to];
    if (!target) continue;
    linkedNodes.push({ relation: edge.relation, ...target });
    if (target.type === 'spec' && target.file) linkedSpecFiles.add(target.file);
  }
  for (const edge of data.tGraph.reverseAdjacency?.[`ticket:${key}`] || []) {
    const src = data.tGraph.nodes?.[edge.from];
    if (!src) continue;
    linkedNodes.push({ relation: `rev:${edge.relation}`, ...src });
    if (src.type === 'spec' && src.file) linkedSpecFiles.add(src.file);
  }

  const allTests = buildEnrichedTests(data.codeCorpus);
  const matchingTests = allTests.filter(
    t =>
      linkedSpecFiles.has(t.file) ||
      t.tags.some(tag => tag.toUpperCase() === `@${key}`) ||
      t.parent.toUpperCase().includes(key) ||
      t.name.toUpperCase().includes(key)
  );
  for (const t of matchingTests) linkedSpecFiles.add(t.file);

  return {
    ticketKey: key,
    foundInJiraCorpus: jiraMatches.length > 0,
    foundInTicketGraph: Boolean(ticketNode),
    ticketMeta: jiraMatches.find(c => c.kind === 'jira_ticket')
      ? {
          signature: jiraMatches.find(c => c.kind === 'jira_ticket').signature,
          module: jiraMatches.find(c => c.kind === 'jira_ticket').module,
          status: jiraMatches.find(c => c.kind === 'jira_ticket').status || null,
          issueType: jiraMatches.find(c => c.kind === 'jira_ticket').issueType || null
        }
      : null,
    testPlans: jiraMatches.filter(c => c.kind === 'test_plan').map(c => c.file),
    testCasesInPlan: jiraMatches.filter(c => c.kind === 'test_case').length,
    manualReports: jiraMatches.filter(c => c.kind === 'manual_report').map(c => c.file),
    automatedSpecs: Array.from(linkedSpecFiles).sort(),
    automatedTestsCount: matchingTests.length,
    automatedTests: matchingTests.map(t => ({
      name: t.name,
      file: t.file,
      startLine: t.startLine,
      endLine: t.endLine,
      isNegative: t.isNegative
    }))
  };
}

function runUsesQuery(data, targetRaw) {
  const needle = String(targetRaw || '').toLowerCase().trim();
  const nodes = Object.values(data.sGraph.nodes || {});
  const matchedNodes = nodes.filter(
    n =>
      (n.name || '').toLowerCase() === needle ||
      (n.file || '').toLowerCase() === needle ||
      (n.id || '').toLowerCase() === needle ||
      (n.name || '').toLowerCase().includes(needle) ||
      (n.file || '').toLowerCase().includes(needle)
  );

  // Deduplicate and expand 1-hop + 2-hop dependents (e.g., Page -> Fixture -> Spec)
  const results = [];
  for (const node of matchedNodes.slice(0, 10)) {
    const directUsers = [];
    const transitiveSpecs = new Set();
    const outgoing = [];

    for (const edge of data.sGraph.reverseAdjacency?.[node.id] || []) {
      const fromNode = data.sGraph.nodes?.[edge.from];
      if (!fromNode) continue;
      directUsers.push({ relation: edge.relation, type: fromNode.type, name: fromNode.name, file: fromNode.file || null });
      if (fromNode.type === 'spec' && fromNode.file) transitiveSpecs.add(fromNode.file);
      // 2-hop through fixtures or base pages
      for (const edge2 of data.sGraph.reverseAdjacency?.[fromNode.id] || []) {
        const from2 = data.sGraph.nodes?.[edge2.from];
        if (from2?.type === 'spec' && from2.file) transitiveSpecs.add(from2.file);
      }
    }

    for (const edge of data.sGraph.adjacency?.[node.id] || []) {
      const toNode = data.sGraph.nodes?.[edge.to];
      if (!toNode) continue;
      outgoing.push({ relation: edge.relation, type: toNode.type, name: toNode.name, file: toNode.file || null });
    }

    results.push({
      node: { id: node.id, type: node.type, name: node.name, file: node.file || null, startLine: node.startLine || null, endLine: node.endLine || null },
      directDependents: directUsers,
      impactedSpecs: Array.from(transitiveSpecs).sort(),
      dependencies: outgoing
    });
  }

  return {
    query: targetRaw,
    matchedNodes: results.length,
    results
  };
}

function runCoverageQuery(data, opts) {
  const ticketNodes = Object.values(data.tGraph.nodes || {}).filter(n => n.type === 'ticket');
  const rows = [];

  for (const tn of ticketNodes) {
    const key = tn.name || tn.id.replace(/^ticket:/, '');
    const edges = data.tGraph.adjacency?.[tn.id] || [];
    const specs = edges
      .filter(e => e.relation === 'verified_by_spec')
      .map(e => data.tGraph.nodes?.[e.to]?.file)
      .filter(Boolean);
    const hasPlan = edges.some(e => e.relation === 'has_test_plan');
    const hasManual = edges.some(e => e.relation === 'verified_manually_by');
    rows.push({
      ticketKey: key,
      module: tn.module || 'general',
      hasTestPlan: hasPlan,
      hasManualReport: hasManual,
      automatedSpecs: Array.from(new Set(specs)).sort(),
      automated: specs.length > 0
    });
  }

  rows.sort((a, b) => {
    const na = parseInt((a.ticketKey.match(/\d+/) || ['0'])[0], 10);
    const nb = parseInt((b.ticketKey.match(/\d+/) || ['0'])[0], 10);
    return na - nb;
  });

  const automatedCount = rows.filter(r => r.automated).length;
  const plannedCount = rows.filter(r => r.hasTestPlan).length;
  const manualCount = rows.filter(r => r.hasManualReport).length;
  const filteredRows = opts.missingOnly ? rows.filter(r => !r.automated) : rows;

  return {
    totalTicketsInGraph: rows.length,
    automatedTickets: automatedCount,
    ticketsWithTestPlans: plannedCount,
    ticketsWithManualReports: manualCount,
    automationCoveragePct: rows.length ? Math.round((automatedCount / rows.length) * 1000) / 10 : 0,
    tickets: filteredRows
  };
}

function aggregateBandit(banditEntries) {
  const map = new Map();
  for (const e of banditEntries) {
    const key = `${e.page || 'unknown'}::${e.selector || ''}`;
    if (!map.has(key)) {
      map.set(key, { page: e.page || 'unknown', selector: e.selector || '', strategy: e.strategy || 'unknown', successes: 0, failures: 0 });
    }
    const rec = map.get(key);
    if (e.outcome === 'success') rec.successes++;
    else rec.failures++;
  }
  return Array.from(map.values()).map(r => {
    const total = r.successes + r.failures;
    return { ...r, total, successRate: total ? Math.round((r.successes / total) * 1000) / 10 : 100 };
  });
}

function runFlakyQuery(data, opts) {
  const limit = opts.limit || 15;
  const testStats = new Map();

  for (const e of data.experience) {
    const key = `${e.spec || 'unknown'}::${e.title || ''}`;
    if (!testStats.has(key)) {
      testStats.set(key, { spec: e.spec || 'unknown', title: e.title || '', wins: 0, failures: 0, lastFailure: null });
    }
    const rec = testStats.get(key);
    if (e.kind === 'win') rec.wins++;
    else {
      rec.failures++;
      rec.lastFailure = e.timestamp || rec.lastFailure;
    }
  }

  const failingTests = Array.from(testStats.values())
    .filter(r => r.failures > 0)
    .sort((a, b) => b.failures - a.failures || a.wins - b.wins)
    .slice(0, limit);

  const fragileSelectors = aggregateBandit(data.bandit)
    .filter(s => s.failures > 0)
    .sort((a, b) => a.successRate - b.successRate || b.failures - a.failures)
    .slice(0, limit);

  return {
    totalExperienceEvents: data.experience.length,
    uniqueTestsTracked: testStats.size,
    testsWithFailuresCount: Array.from(testStats.values()).filter(r => r.failures > 0).length,
    topFailingTests: failingTests,
    fragileSelectorsCount: aggregateBandit(data.bandit).filter(s => s.failures > 0).length,
    fragileSelectors
  };
}

function parseCliArgs(argv = process.argv.slice(2)) {
  let command = 'summary';
  const positional = [];
  const opts = {
    module: null,
    tag: null,
    fixture: null,
    spec: null,
    filter: null,
    negative: false,
    positive: false,
    countOnly: false,
    missingOnly: false,
    limit: null,
    json: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--summary') command = 'summary';
    else if (arg === '--json') opts.json = true;
    else if (arg === '--negative') opts.negative = true;
    else if (arg === '--positive') opts.positive = true;
    else if (arg === '--count-only') opts.countOnly = true;
    else if (arg === '--missing-only') opts.missingOnly = true;
    else if (arg === '--module' && argv[i + 1]) { opts.module = argv[++i]; }
    else if (arg === '--tag' && argv[i + 1]) { opts.tag = argv[++i]; }
    else if (arg === '--fixture' && argv[i + 1]) { opts.fixture = argv[++i]; }
    else if (arg === '--spec' && argv[i + 1]) { opts.spec = argv[++i]; }
    else if (arg === '--filter' && argv[i + 1]) { opts.filter = argv[++i]; }
    else if (arg === '--limit' && argv[i + 1]) { opts.limit = parseInt(argv[++i], 10) || null; }
    else if (!arg.startsWith('--')) positional.push(arg);
  }

  if (positional.length > 0) {
    const first = positional[0].toLowerCase();
    if (['summary', 'tests', 'ticket', 'uses', 'coverage', 'flaky'].includes(first)) {
      command = first;
      positional.shift();
    }
  }

  return { command, positional, opts };
}

function renderSummary(res) {
  console.log('\n📊 CTMQ Repository & Knowledge Inventory (Deterministic .context/ Query)');
  console.log('='.repeat(78));
  console.log(`🧪 Automated Tests:  ${res.automation.totalTests} tests across ${res.automation.totalSpecs} specs`);
  console.log(`   • Positive/Happy: ${res.automation.positiveTests}  |  Negative/Validation/Error: ${res.automation.negativeTests}`);
  console.log(
    `📦 Framework Code:   ${res.automation.pageObjectClasses} Page Objects (${res.automation.pageObjectMethods} methods) ` +
    `| ${res.automation.fixtures} fixtures | ${res.automation.testDataChunks} data exports | ${res.automation.utilityChunks} utils`
  );
  console.log(
    `🧠 Knowledge Base:   ${res.knowledge.totalChunks} chunks (${res.knowledge.jiraChunks} Jira + ${res.knowledge.docsChunks} Docs + ${res.knowledge.codeChunks} Code)`
  );
  console.log(
    `   • Jira Corpus:    ${res.knowledge.jiraTickets} tickets, ${res.knowledge.testPlans} test plans (${res.knowledge.testPlanCases} TCs), ${res.knowledge.manualReports} manual reports`
  );
  console.log(
    `   • Domain Docs:    ${res.knowledge.domainDocs} domain rules, ${res.knowledge.gotchas} gotchas, ${res.knowledge.dataStrategyDocs} data strategy, ${res.knowledge.explorations} explorations`
  );
  console.log(
    `🕸️  Knowledge Graph:  Structural (${res.graphs.structuralNodes}n / ${res.graphs.structuralEdges}e) | Tickets (${res.graphs.ticketNodes}n / ${res.graphs.ticketEdges}e)`
  );
  console.log(
    `📈 Learning Store:   ${res.learning.experienceEvents} experience events (${res.learning.experienceWins} wins / ${res.learning.experienceFailures} fails) ` +
    `| ${res.learning.trackedSelectors} tracked selectors (${res.learning.fragileSelectors} fragile)`
  );

  console.log('\n📁 Tests by Module:');
  for (const m of res.automation.moduleBreakdown) {
    console.log(
      `   • ${m.module.padEnd(18)} ${String(m.specs).padStart(2)} specs | ${String(m.tests).padStart(3)} tests ` +
      `(neg: ${m.negativeTests}, pos: ${m.positiveTests})`
    );
  }

  const tagSummary = Object.entries(res.tags.frameworkTags)
    .slice(0, 12)
    .map(([t, c]) => `${t}(${c})`)
    .join(', ');
  console.log(`\n🏷️  Top Tags: ${tagSummary} | ${res.tags.taggedTicketsCount} distinct @CTMQ-* tags`);
  console.log('='.repeat(78) + '\n');
}

function renderTests(res) {
  console.log(`\n🧪 Exhaustive Test Query — Matched ${res.matchedCount} / ${res.totalInRepo} tests across ${res.matchedSpecs} specs`);
  const active = Object.entries(res.filtersApplied)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
  if (active) console.log(`   Filters: ${active}`);
  console.log('='.repeat(78));

  console.log('📁 Module Breakdown:');
  for (const [mod, cnt] of Object.entries(res.byModule).sort((a, b) => b[1] - a[1])) {
    console.log(`   • ${mod.padEnd(18)} ${cnt} tests`);
  }

  if (res.tests.length > 0) {
    console.log('\n📋 Matching Tests:');
    let lastFile = null;
    for (const t of res.tests) {
      if (t.file !== lastFile) {
        console.log(`\n  📄 ${t.file} (${res.bySpec[t.file]} matched)`);
        lastFile = t.file;
      }
      const negNote = t.isNegative && t.negativeReasons.length ? ` [${t.negativeReasons.slice(0, 3).join(', ')}]` : '';
      console.log(`     • L${t.startLine}-${t.endLine}: ${t.name}${negNote}`);
    }
  }
  console.log('\n' + '='.repeat(78) + '\n');
}

function renderTicket(res) {
  console.log(`\n🎫 Ticket Traceability: ${res.ticketKey}`);
  console.log('='.repeat(78));
  if (res.ticketMeta) {
    console.log(`   Summary:        ${res.ticketMeta.signature} [module:${res.ticketMeta.module}]`);
  } else {
    console.log(`   Jira Corpus:    ${res.foundInJiraCorpus ? 'Found' : 'Not cached in jira-corpus.json'}`);
  }
  console.log(`   Test Plans:     ${res.testPlans.length ? res.testPlans.join(', ') : 'none'} (${res.testCasesInPlan} plan TCs)`);
  console.log(`   Manual Reports: ${res.manualReports.length ? res.manualReports.join(', ') : 'none'}`);
  console.log(`   Automated:      ${res.automatedTestsCount} tests across ${res.automatedSpecs.length} spec(s)`);
  for (const spec of res.automatedSpecs) console.log(`     • ${spec}`);
  if (res.automatedTests.length > 0) {
    console.log('\n   🧪 Automated Tests:');
    for (const t of res.automatedTests) {
      console.log(`     • ${t.file}:L${t.startLine}-${t.endLine} — ${t.name}${t.isNegative ? ' [negative]' : ''}`);
    }
  }
  console.log('='.repeat(78) + '\n');
}

function renderUses(res) {
  console.log(`\n🕸️  Structural Dependency Lookup: "${res.query}" (${res.matchedNodes} node match${res.matchedNodes === 1 ? '' : 'es'})`);
  console.log('='.repeat(78));
  if (res.matchedNodes === 0) {
    console.log('   No matching structural graph node found.');
  }
  for (const r of res.results) {
    console.log(`\n  🔹 [${r.node.type}] ${r.node.name}${r.node.file ? ` (${r.node.file})` : ''}`);
    console.log(`     • Impacted Specs (${r.impactedSpecs.length}): ${r.impactedSpecs.length ? r.impactedSpecs.join(', ') : 'none'}`);
    if (r.directDependents.length) {
      const depStr = r.directDependents.map(d => `${d.name} [${d.relation}]`).join(', ');
      console.log(`     • Direct Dependents (${r.directDependents.length}): ${depStr}`);
    }
    if (r.dependencies.length) {
      const outStr = r.dependencies.map(d => `${d.name} [${d.relation}]`).join(', ');
      console.log(`     • Uses (${r.dependencies.length}): ${outStr}`);
    }
  }
  console.log('\n' + '='.repeat(78) + '\n');
}

function renderCoverage(res) {
  console.log(
    `\n📈 Jira → Automation Coverage: ${res.automatedTickets}/${res.totalTicketsInGraph} tickets (${res.automationCoveragePct}%)`
  );
  console.log(`   Test Plans: ${res.ticketsWithTestPlans} | Manual Reports: ${res.ticketsWithManualReports}`);
  console.log('='.repeat(78));
  for (const r of res.tickets) {
    const icon = r.automated ? '✅' : r.hasTestPlan ? '📋' : '⬜';
    const specs = r.automatedSpecs.length ? r.automatedSpecs.join(', ') : 'no automated spec';
    console.log(`   ${icon} ${r.ticketKey.padEnd(9)} [${r.module.padEnd(14)}] ${specs}`);
  }
  console.log('='.repeat(78) + '\n');
}

function renderFlaky(res) {
  console.log(`\n🔥 Reliability & Selector Health (${res.totalExperienceEvents} experience events, ${res.uniqueTestsTracked} tests tracked)`);
  console.log('='.repeat(78));
  console.log(`   Tests with recorded failures: ${res.testsWithFailuresCount}`);
  for (const t of res.topFailingTests) {
    console.log(`   • [fails:${t.failures} | wins:${t.wins}] ${t.spec} — "${t.title}"`);
  }
  console.log(`\n   Fragile Selectors (bandit failures > 0): ${res.fragileSelectorsCount}`);
  for (const s of res.fragileSelectors) {
    console.log(`   • [${s.successRate}% | fail:${s.failures}/${s.total}] ${s.page}: ${s.selector}`);
  }
  console.log('='.repeat(78) + '\n');
}

function runCli() {
  const { command, positional, opts } = parseCliArgs();
  const data = loadContextData();
  let result;

  if (command === 'summary') {
    result = runSummary(data);
    if (opts.json) return console.log(JSON.stringify(result, null, 2));
    return renderSummary(result);
  }
  if (command === 'tests') {
    result = runTestsQuery(data, opts);
    if (opts.json) return console.log(JSON.stringify(result, null, 2));
    return renderTests(result);
  }
  if (command === 'ticket') {
    if (!positional[0]) {
      console.error('❌ Usage: npm run repo:query -- ticket <CTMQ-XX> [--json]');
      process.exit(1);
    }
    result = runTicketQuery(data, positional[0]);
    if (opts.json) return console.log(JSON.stringify(result, null, 2));
    return renderTicket(result);
  }
  if (command === 'uses') {
    if (!positional[0]) {
      console.error('❌ Usage: npm run repo:query -- uses <PageObject|fixture|file> [--json]');
      process.exit(1);
    }
    result = runUsesQuery(data, positional[0]);
    if (opts.json) return console.log(JSON.stringify(result, null, 2));
    return renderUses(result);
  }
  if (command === 'coverage') {
    result = runCoverageQuery(data, opts);
    if (opts.json) return console.log(JSON.stringify(result, null, 2));
    return renderCoverage(result);
  }
  if (command === 'flaky') {
    result = runFlakyQuery(data, opts);
    if (opts.json) return console.log(JSON.stringify(result, null, 2));
    return renderFlaky(result);
  }
}

if (require.main === module) {
  runCli();
}

module.exports = {
  loadContextData,
  runSummary,
  runTestsQuery,
  runTicketQuery,
  runUsesQuery,
  runCoverageQuery,
  runFlakyQuery
};
