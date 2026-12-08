/**
 * Partitioned Knowledge Graph Builder (Phase 6.1)
 *
 * Builds two lightweight, partitioned graph files under `.context/`:
 *   1. `.context/graph-structural.json` — Hot-path code & gotcha dependency graph:
 *        Spec <-> Fixture <-> PageObject <-> BaseClass / TestData / Util / Route / Gotcha
 *      (Zero raw Jira ticket bloat so automation-scope traversal stays <5ms at 2,000+ tickets.)
 *   2. `.context/graph-tickets.json` — Requirements & traceability graph:
 *        Ticket <-> Subtask / LinkedTicket / TestPlan / ManualReport / Spec / Module / DomainDoc
 *
 * Usage:
 *   node scripts/context-engine/graph-builder.js
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../');
const CONTEXT_DIR = path.join(REPO_ROOT, '.context');
const STRUCTURAL_GRAPH_PATH = path.join(CONTEXT_DIR, 'graph-structural.json');
const TICKETS_GRAPH_PATH = path.join(CONTEXT_DIR, 'graph-tickets.json');

const TICKET_KEY_RE = /\b([A-Z][A-Z0-9]+-\d+)\b/g;
const IMPORT_RE = /import\s+(?:type\s+)?[\s\S]*?\s+from\s+['"]([^'"]+)['"]/g;
const ROUTE_RE = /(?:navigate|goto|waitForURL|url\(\)\.includes)\(\s*['"`](\/[a-zA-Z0-9/_:-]*)['"`]/g;
const API_ROUTE_RE = /['"`](\/api\/[a-zA-Z0-9/_:-]+)['"`]/g;

function normalizeRelPath(absOrRel) {
  const rel = path.isAbsolute(absOrRel) ? path.relative(REPO_ROOT, absOrRel) : absOrRel;
  return rel.replace(/\\/g, '/');
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function resolveTsImport(fromRelFile, specifier) {
  if (!specifier || !specifier.startsWith('.')) return null;
  const baseDir = path.dirname(path.join(REPO_ROOT, fromRelFile));
  const raw = path.resolve(baseDir, specifier);
  const candidates = [raw, `${raw}.ts`, `${raw}.js`, path.join(raw, 'index.ts')];
  for (const cand of candidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return normalizeRelPath(cand);
    }
  }
  return null;
}

function extractImports(relFile) {
  const fullPath = path.join(REPO_ROOT, relFile);
  if (!fs.existsSync(fullPath)) return [];
  const src = fs.readFileSync(fullPath, 'utf-8');
  const resolved = new Set();
  IMPORT_RE.lastIndex = 0;
  let m;
  while ((m = IMPORT_RE.exec(src)) !== null) {
    const target = resolveTsImport(relFile, m[1]);
    if (target) resolved.add(target);
  }
  return Array.from(resolved).sort();
}

function extractTicketKeys(text) {
  if (!text || typeof text !== 'string') return [];
  const keys = new Set();
  TICKET_KEY_RE.lastIndex = 0;
  let m;
  while ((m = TICKET_KEY_RE.exec(text)) !== null) {
    keys.add(m[1].toUpperCase());
  }
  return Array.from(keys).sort();
}

function extractRoutes(text) {
  if (!text || typeof text !== 'string') return [];
  const routes = new Set();
  for (const re of [ROUTE_RE, API_ROUTE_RE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      let route = m[1].trim();
      // Normalize trailing dynamic segments or query fragments
      route = route.replace(/\?.*$/, '').replace(/\/+$/, '') || '/';
      if (route.length >= 2 && route.length <= 64) {
        routes.add(route);
      }
    }
  }
  return Array.from(routes).sort();
}

function createGraphBuilder(name) {
  const nodes = Object.create(null);
  const edgeMap = new Map();

  function addNode(id, type, meta = {}) {
    if (!id) return;
    if (!nodes[id]) {
      nodes[id] = { id, type, ...meta };
    } else {
      nodes[id] = { ...nodes[id], ...meta, id, type: nodes[id].type || type };
    }
  }

  function addEdge(from, relation, to) {
    if (!from || !to || from === to) return;
    const key = `${from}|${relation}|${to}`;
    if (!edgeMap.has(key)) {
      edgeMap.set(key, { from, relation, to });
    }
  }

  function finalize() {
    const edges = Array.from(edgeMap.values()).sort((a, b) =>
      `${a.from}|${a.relation}|${a.to}`.localeCompare(`${b.from}|${b.relation}|${b.to}`)
    );

    // Filter out any edge referencing a missing node so graph invariants stay 100% clean
    const validEdges = edges.filter(e => Boolean(nodes[e.from] && nodes[e.to]));
    const adjacency = Object.create(null);
    const reverseAdjacency = Object.create(null);

    for (const e of validEdges) {
      if (!adjacency[e.from]) adjacency[e.from] = [];
      adjacency[e.from].push({ relation: e.relation, to: e.to });

      if (!reverseAdjacency[e.to]) reverseAdjacency[e.to] = [];
      reverseAdjacency[e.to].push({ relation: e.relation, from: e.from });
    }

    const nodeCountsByType = {};
    for (const n of Object.values(nodes)) {
      nodeCountsByType[n.type] = (nodeCountsByType[n.type] || 0) + 1;
    }

    return {
      metadata: {
        version: '1.0.0',
        partition: name,
        generatedAt: new Date().toISOString(),
        totalNodes: Object.keys(nodes).length,
        totalEdges: validEdges.length,
        nodeCountsByType
      },
      nodes,
      edges: validEdges,
      adjacency,
      reverseAdjacency
    };
  }

  return { addNode, addEdge, finalize, nodes };
}

/**
 * Infers which module a Page Object, Spec, or Route belongs to for Gotcha & Domain linkage.
 */
function inferCodeModule(fileOrName) {
  const s = String(fileOrName || '').toLowerCase();
  if (/order[-_]?type/.test(s)) return 'order-types';
  if (/long[-_]?term/.test(s)) return 'long-term-orders';
  if (/\border/.test(s)) return 'orders';
  if (/certif/.test(s)) return 'certifications';
  if (/specialt/.test(s)) return 'specialties';
  if (/shift/.test(s)) return 'shifts';
  if (/status/.test(s)) return 'status-options';
  if (/\btemp/.test(s)) return 'temps';
  if (/\bclient/.test(s)) return 'clients';
  if (/report/.test(s)) return 'reports';
  if (/\buser|login|auth/.test(s)) return 'users';
  if (/\badmin/.test(s)) return 'admin';
  if (/nav|layout/.test(s)) return 'navigation';
  return 'general';
}

/**
 * Builds both `.context/graph-structural.json` and `.context/graph-tickets.json`
 * from the 3 Phase 5 corpora + TypeScript import / inheritance structure.
 */
function buildKnowledgeGraph(options = {}) {
  const { silent = false } = options;
  const start = Date.now();

  const codeCorpus = readJsonIfExists(path.join(CONTEXT_DIR, 'code-corpus.json')) || { chunks: [] };
  const jiraCorpus = readJsonIfExists(path.join(CONTEXT_DIR, 'jira-corpus.json')) || { chunks: [] };
  const docsCorpus = readJsonIfExists(path.join(CONTEXT_DIR, 'docs-corpus.json')) || { chunks: [] };

  const structural = createGraphBuilder('structural');
  const tickets = createGraphBuilder('tickets');

  // Lookup helpers
  const classNameToNodeId = new Map();
  const pageFileToNodeId = new Map();
  const fixtureNameToNodeId = new Map();
  const specFileToNodeId = new Map();
  const specBasenameToNodeId = new Map();

  // -------------------------------------------------------------------------
  // 1. STRUCTURAL GRAPH: Page Objects, Fixtures, Specs, Data, Utils, Routes, Gotchas
  // -------------------------------------------------------------------------

  // 1a. Page Objects (classes)
  const classChunks = codeCorpus.chunks.filter(c => c.kind === 'class');
  for (const c of classChunks) {
    const file = normalizeRelPath(c.file);
    const nodeId = `page:${file}`;
    const mod = inferCodeModule(`${c.name} ${file}`);
    structural.addNode(nodeId, 'page_object', {
      name: c.name,
      file,
      module: mod,
      chunkId: c.id,
      startLine: c.startLine,
      endLine: c.endLine
    });
    classNameToNodeId.set(c.name, nodeId);
    pageFileToNodeId.set(file, nodeId);
  }

  // Class inheritance + file imports + routes from Page Object files
  for (const c of classChunks) {
    const file = normalizeRelPath(c.file);
    const pageId = pageFileToNodeId.get(file);
    const sigMatch = (c.signature || '').match(/extends\s+([A-Za-z0-9_]+)/);
    if (sigMatch && classNameToNodeId.has(sigMatch[1])) {
      structural.addEdge(pageId, 'extends', classNameToNodeId.get(sigMatch[1]));
    }

    const fullPath = path.join(REPO_ROOT, file);
    if (fs.existsSync(fullPath)) {
      const src = fs.readFileSync(fullPath, 'utf-8');
      for (const route of extractRoutes(src)) {
        const routeId = `route:${route}`;
        structural.addNode(routeId, 'route', { name: route, module: inferCodeModule(route) });
        structural.addEdge(pageId, 'navigates_route', routeId);
      }
      for (const imp of extractImports(file)) {
        if (imp.startsWith('test-data/')) {
          const dataId = `data:${imp}`;
          structural.addNode(dataId, 'test_data', { name: path.basename(imp, '.ts'), file: imp, module: inferCodeModule(imp) });
          structural.addEdge(pageId, 'imports_data', dataId);
        } else if (imp.startsWith('utils/')) {
          const utilId = `util:${imp}`;
          structural.addNode(utilId, 'util', { name: path.basename(imp, '.ts'), file: imp });
          structural.addEdge(pageId, 'imports_util', utilId);
        } else if (imp.startsWith('pages/') && pageFileToNodeId.has(imp)) {
          structural.addEdge(pageId, 'imports_page', pageFileToNodeId.get(imp));
        }
      }
    }
  }

  // 1b. Test Data & Utils standalone nodes (ensure every file in corpus is represented)
  for (const c of codeCorpus.chunks) {
    const file = normalizeRelPath(c.file);
    if (c.kind === 'data') {
      const dataId = `data:${file}`;
      structural.addNode(dataId, 'test_data', {
        name: path.basename(file, '.ts'),
        file,
        module: inferCodeModule(file),
        chunkId: c.id
      });
    } else if (c.kind === 'util') {
      const utilId = `util:${file}`;
      structural.addNode(utilId, 'util', {
        name: path.basename(file, '.ts'),
        file,
        chunkId: c.id
      });
    }
  }

  // 1c. Fixtures -> Page Objects & Utils
  const fixtureChunks = codeCorpus.chunks.filter(c => c.kind === 'fixture');
  for (const c of fixtureChunks) {
    const fixId = `fixture:${c.name}`;
    structural.addNode(fixId, 'fixture', {
      name: c.name,
      file: normalizeRelPath(c.file),
      chunkId: c.id,
      startLine: c.startLine,
      endLine: c.endLine
    });
    fixtureNameToNodeId.set(c.name, fixId);

    const codeText = `${c.signature || ''}\n${c.code || ''}`;
    for (const [clsName, pageId] of classNameToNodeId.entries()) {
      const re = new RegExp(`\\b${clsName}\\b`);
      if (re.test(codeText)) {
        structural.addEdge(fixId, 'instantiates', pageId);
      }
    }
    if (/\bTestCleanup\b/.test(codeText)) {
      const utilId = 'util:utils/testCleanup.ts';
      structural.addNode(utilId, 'util', { name: 'testCleanup', file: 'utils/testCleanup.ts' });
      structural.addEdge(fixId, 'uses_util', utilId);
    }
  }

  // 1d. Specs -> Fixtures, Data, Utils, Routes, Tickets
  const specFiles = new Set(
    codeCorpus.chunks.filter(c => c.kind === 'test').map(c => normalizeRelPath(c.file))
  );

  for (const specFile of Array.from(specFiles).sort()) {
    const specId = `spec:${specFile}`;
    const specTests = codeCorpus.chunks.filter(
      c => c.kind === 'test' && normalizeRelPath(c.file) === specFile
    );
    const mod = inferCodeModule(specFile);
    const describes = Array.from(new Set(specTests.map(t => t.parent).filter(Boolean)));
    const specChunkIds = specTests.map(t => t.id);

    structural.addNode(specId, 'spec', {
      name: path.basename(specFile),
      file: specFile,
      module: mod,
      testCount: specTests.length,
      describes,
      chunkIds: specChunkIds
    });
    specFileToNodeId.set(specFile, specId);
    specBasenameToNodeId.set(path.basename(specFile), specId);

    // Also add lightweight spec node in tickets graph for ticket -> spec traceability
    tickets.addNode(specId, 'spec', {
      name: path.basename(specFile),
      file: specFile,
      module: mod,
      testCount: specTests.length
    });

    // Spec -> Fixtures
    const usedFixtures = new Set();
    for (const t of specTests) {
      if (Array.isArray(t.fixtures)) {
        for (const f of t.fixtures) usedFixtures.add(f);
      }
    }
    for (const f of usedFixtures) {
      if (fixtureNameToNodeId.has(f)) {
        structural.addEdge(specId, 'uses_fixture', fixtureNameToNodeId.get(f));
      }
    }

    // Spec -> Imports (test-data, utils, pages) + Ticket mentions + Routes
    const fullSpecPath = path.join(REPO_ROOT, specFile);
    if (fs.existsSync(fullSpecPath)) {
      const src = fs.readFileSync(fullSpecPath, 'utf-8');
      for (const imp of extractImports(specFile)) {
        if (imp.startsWith('test-data/')) {
          const dataId = `data:${imp}`;
          structural.addNode(dataId, 'test_data', { name: path.basename(imp, '.ts'), file: imp, module: inferCodeModule(imp) });
          structural.addEdge(specId, 'imports_data', dataId);
        } else if (imp.startsWith('utils/')) {
          const utilId = `util:${imp}`;
          structural.addNode(utilId, 'util', { name: path.basename(imp, '.ts'), file: imp });
          structural.addEdge(specId, 'imports_util', utilId);
        } else if (imp.startsWith('pages/') && pageFileToNodeId.has(imp)) {
          structural.addEdge(specId, 'imports_page', pageFileToNodeId.get(imp));
        }
      }

      for (const route of extractRoutes(src)) {
        const routeId = `route:${route}`;
        structural.addNode(routeId, 'route', { name: route, module: inferCodeModule(route) });
        structural.addEdge(specId, 'navigates_route', routeId);
      }

      // Link specs to Jira tickets referenced in describe blocks / titles / comments
      const mentionedTickets = extractTicketKeys(src);
      for (const key of mentionedTickets) {
        const ticketId = `ticket:${key}`;
        tickets.addNode(ticketId, 'ticket', { ticketKey: key, name: key });
        tickets.addEdge(ticketId, 'verified_by_spec', specId);
      }
    }
  }

  // 1e. Gotchas (from Corpus 2) -> Page Objects, Routes, Specs (Structural Graph)
  const gotchaChunks = docsCorpus.chunks.filter(c => c.kind === 'gotcha');
  for (const g of gotchaChunks) {
    const gotchaId = `gotcha:${g.id}`;
    const gMod = g.module || inferCodeModule(g.name);
    structural.addNode(gotchaId, 'gotcha', {
      name: g.name,
      file: normalizeRelPath(g.file),
      module: gMod,
      chunkId: g.id,
      evidenceTier: g.evidenceTier || 'Active',
      startLine: g.startLine,
      endLine: g.endLine
    });

    const gotchaText = `${g.name || ''}\n${g.text || ''}`;
    let linkedSpecific = false;

    // Explicit class / page mentions
    for (const [clsName, pageId] of classNameToNodeId.entries()) {
      if (new RegExp(`\\b${clsName}\\b`, 'i').test(gotchaText)) {
        structural.addEdge(pageId, 'has_gotcha', gotchaId);
        linkedSpecific = true;
      }
    }

    // Explicit route mentions
    for (const route of extractRoutes(gotchaText)) {
      const routeId = `route:${route}`;
      if (structural.nodes[routeId]) {
        structural.addEdge(routeId, 'has_gotcha', gotchaId);
        linkedSpecific = true;
      }
    }

    // Module-level linkage to Page Objects & Specs
    if (gMod && gMod !== 'general') {
      for (const node of Object.values(structural.nodes)) {
        if (node.type === 'page_object' && node.module === gMod) {
          structural.addEdge(node.id, 'has_gotcha', gotchaId);
        } else if (!linkedSpecific && node.type === 'spec' && node.module === gMod) {
          structural.addEdge(node.id, 'has_gotcha', gotchaId);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. TICKETS GRAPH: Tickets, Subtasks, LinkedTickets, TestPlans, ManualReports, Modules, DomainDocs
  // -------------------------------------------------------------------------
  for (const c of jiraCorpus.chunks) {
    const key = c.ticketKey ? c.ticketKey.toUpperCase() : null;
    const mod = c.module || 'general';

    if (mod && mod !== 'general') {
      tickets.addNode(`module:${mod}`, 'module', { name: mod });
    }

    if (c.kind === 'jira_ticket' && key) {
      const ticketId = `ticket:${key}`;
      tickets.addNode(ticketId, 'ticket', {
        ticketKey: key,
        name: c.name,
        status: c.status,
        issueType: c.issueType,
        module: mod,
        chunkId: c.id
      });
      if (mod && mod !== 'general') {
        tickets.addEdge(ticketId, 'belongs_to_module', `module:${mod}`);
      }

      // Explicit Jira linkedIssues + ticket mentions in description
      const relatedKeys = new Set(Array.isArray(c.linkedIssues) ? c.linkedIssues : []);
      for (const refKey of extractTicketKeys(c.text || '')) {
        if (refKey !== key) relatedKeys.add(refKey);
      }
      for (const relKey of relatedKeys) {
        const relId = `ticket:${relKey.toUpperCase()}`;
        tickets.addNode(relId, 'ticket', { ticketKey: relKey.toUpperCase(), name: relKey.toUpperCase() });
        tickets.addEdge(ticketId, 'links_to', relId);
      }
    } else if (c.kind === 'jira_subtask' && key) {
      const subId = `subtask:${key}`;
      tickets.addNode(subId, 'subtask', {
        ticketKey: key,
        name: c.name,
        status: c.status,
        parentTicket: c.parent,
        chunkId: c.id
      });
      if (c.parent && /^CTMQ-\d+$/i.test(c.parent)) {
        const parentId = `ticket:${c.parent.toUpperCase()}`;
        tickets.addNode(parentId, 'ticket', { ticketKey: c.parent.toUpperCase(), name: c.parent.toUpperCase() });
        tickets.addEdge(parentId, 'has_subtask', subId);
      }
    } else if (c.kind === 'test_plan' && key) {
      const planId = `plan:${normalizeRelPath(c.file)}`;
      const ticketId = `ticket:${key}`;
      tickets.addNode(ticketId, 'ticket', { ticketKey: key, name: key, module: mod });
      tickets.addNode(planId, 'test_plan', {
        ticketKey: key,
        name: c.name,
        file: normalizeRelPath(c.file),
        module: mod,
        chunkId: c.id,
        startLine: c.startLine,
        endLine: c.endLine
      });
      tickets.addEdge(ticketId, 'has_test_plan', planId);
      if (mod && mod !== 'general') {
        tickets.addEdge(ticketId, 'belongs_to_module', `module:${mod}`);
      }

      // Cross-link any specs mentioned inside the test plan file (supports nested tests/<folder>/*.spec.ts and legacy flat paths)
      const specRefs = (c.text || '').match(/tests\/[a-zA-Z0-9._/-]+\.spec\.ts/g) || [];
      for (const specRel of new Set(specRefs)) {
        const directId = `spec:${specRel}`;
        const specId = tickets.nodes[directId]
          ? directId
          : specBasenameToNodeId.get(path.basename(specRel));
        if (specId && tickets.nodes[specId]) {
          tickets.addEdge(ticketId, 'verified_by_spec', specId);
          tickets.addEdge(planId, 'verified_by_spec', specId);
        }
      }
    } else if (c.kind === 'manual_report' && key) {
      const reportId = `manual_report:${normalizeRelPath(c.file)}`;
      const ticketId = `ticket:${key}`;
      tickets.addNode(ticketId, 'ticket', { ticketKey: key, name: key, module: mod });
      tickets.addNode(reportId, 'manual_report', {
        ticketKey: key,
        name: c.name,
        file: normalizeRelPath(c.file),
        module: mod,
        chunkId: c.id,
        evidenceTier: c.evidenceTier || 'Observed',
        startLine: c.startLine,
        endLine: c.endLine
      });
      tickets.addEdge(ticketId, 'has_manual_report', reportId);
    }
  }

  // Domain Docs (Corpus 2) -> Modules (Tickets Graph)
  const domainChunks = docsCorpus.chunks.filter(c => c.kind === 'domain_doc' || c.kind === 'exploration');
  for (const d of domainChunks) {
    const docId = `doc:${d.id}`;
    const mod = d.module || 'general';
    tickets.addNode(docId, 'domain_doc', {
      name: d.name,
      file: normalizeRelPath(d.file),
      module: mod,
      chunkId: d.id,
      evidenceTier: d.evidenceTier || 'Active',
      startLine: d.startLine,
      endLine: d.endLine
    });
    if (mod && mod !== 'general') {
      tickets.addNode(`module:${mod}`, 'module', { name: mod });
      tickets.addEdge(docId, 'documents_module', `module:${mod}`);
    }
    for (const refKey of extractTicketKeys(`${d.name || ''}\n${d.text || ''}`)) {
      const ticketId = `ticket:${refKey}`;
      if (tickets.nodes[ticketId]) {
        tickets.addEdge(docId, 'references_ticket', ticketId);
      }
    }
  }

  const structuralGraph = structural.finalize();
  const ticketsGraph = tickets.finalize();

  if (!fs.existsSync(CONTEXT_DIR)) {
    fs.mkdirSync(CONTEXT_DIR, { recursive: true });
  }
  fs.writeFileSync(STRUCTURAL_GRAPH_PATH, JSON.stringify(structuralGraph, null, 2), 'utf-8');
  fs.writeFileSync(TICKETS_GRAPH_PATH, JSON.stringify(ticketsGraph, null, 2), 'utf-8');

  const elapsedMs = Date.now() - start;
  if (!silent) {
    console.log(`🕸️  Partitioned Knowledge Graph Built (${elapsedMs}ms):`);
    console.log(
      `   • Structural Graph: .context/graph-structural.json ` +
      `(${structuralGraph.metadata.totalNodes} nodes, ${structuralGraph.metadata.totalEdges} edges)`
    );
    console.log(
      `   • Tickets Graph:    .context/graph-tickets.json ` +
      `(${ticketsGraph.metadata.totalNodes} nodes, ${ticketsGraph.metadata.totalEdges} edges)`
    );
  }

  return { structuralGraph, ticketsGraph, elapsedMs };
}

function loadStructuralGraph() {
  if (!fs.existsSync(STRUCTURAL_GRAPH_PATH)) {
    return buildKnowledgeGraph({ silent: true }).structuralGraph;
  }
  return JSON.parse(fs.readFileSync(STRUCTURAL_GRAPH_PATH, 'utf-8'));
}

function loadTicketsGraph() {
  if (!fs.existsSync(TICKETS_GRAPH_PATH)) {
    return buildKnowledgeGraph({ silent: true }).ticketsGraph;
  }
  return JSON.parse(fs.readFileSync(TICKETS_GRAPH_PATH, 'utf-8'));
}

/**
 * Expands 1..maxHops neighbors around seed node IDs in a given graph partition.
 * Returns Map<nodeId, { node, hop, viaRelation, fromSeed }>.
 */
function traverseNeighbors(graph, seedIds, options = {}) {
  const { maxHops = 1, allowedNodeTypes = null, direction = 'both' } = options;
  const visited = new Map();
  const queue = [];

  for (const id of seedIds) {
    if (graph.nodes[id]) {
      visited.set(id, { node: graph.nodes[id], hop: 0, viaRelation: 'seed', fromSeed: id });
      queue.push({ id, hop: 0, fromSeed: id });
    }
  }

  while (queue.length > 0) {
    const { id, hop, fromSeed } = queue.shift();
    if (hop >= maxHops) continue;

    const neighbors = [];
    if (direction === 'both' || direction === 'out') {
      for (const e of graph.adjacency[id] || []) {
        neighbors.push({ targetId: e.to, relation: e.relation });
      }
    }
    if (direction === 'both' || direction === 'in') {
      for (const e of graph.reverseAdjacency[id] || []) {
        neighbors.push({ targetId: e.from, relation: `rev:${e.relation}` });
      }
    }

    for (const { targetId, relation } of neighbors) {
      if (visited.has(targetId)) continue;
      const targetNode = graph.nodes[targetId];
      if (!targetNode) continue;
      if (allowedNodeTypes && !allowedNodeTypes.has(targetNode.type)) continue;

      visited.set(targetId, { node: targetNode, hop: hop + 1, viaRelation: relation, fromSeed });
      queue.push({ id: targetId, hop: hop + 1, fromSeed });
    }
  }

  return visited;
}

if (require.main === module) {
  buildKnowledgeGraph();
}

module.exports = {
  STRUCTURAL_GRAPH_PATH,
  TICKETS_GRAPH_PATH,
  buildKnowledgeGraph,
  loadStructuralGraph,
  loadTicketsGraph,
  traverseNeighbors,
  inferCodeModule,
  extractTicketKeys
};
