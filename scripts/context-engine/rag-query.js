/**
 * Role-Scoped Hybrid RAG Engine (Phase 6.2)
 *
 * Combines 4 retrieval tiers via Reciprocal Rank Fusion (k = 60), second-pass local ONNX
 * Cross-Encoder Reranking (Xenova/ms-marco-MiniLM-L-6-v2), Role-Scoped Boundary Isolation,
 * Semantic Duplicate Detection (cosine >= 0.85), Token-Budgeted Outlines, and a Calibrated
 * `ABSTAIN` Safety Gate.
 *
 * Scopes:
 *   --scope planning    (for plan-agent)
 *       Queries: Corpus 1 (Jira + Test Plans + Manual Reports) + Corpus 2 (Domain Docs)
 *                + Partitioned Tickets Graph (`graph-tickets.json`)
 *       Blocks:  Corpus 3 (TypeScript Code AST: pages/, tests/, fixtures/, test-data/, utils/)
 *                and `gotcha` implementation traps.
 *
 *   --scope automation  (for script-agent)
 *       Queries: Corpus 3 (TypeScript Code AST) + Corpus 2 (App Gotchas + Domain Docs)
 *                + Partitioned Structural Graph (`graph-structural.json`)
 *                + Ticket-to-Spec Links (`graph-tickets.json`)
 *
 *   --scope general     (for general / ad-hoc chat Q&A — aliases: all, chat)
 *       Queries: ALL 3 Corpora (Jira + Docs/Gotchas + Code AST)
 *                + BOTH Knowledge Graphs (`graph-tickets.json` + `graph-structural.json`)
 *
 * Usage:
 *   npm run rag:query -- --scope planning "Orders new order modal active client validation"
 *   npm run rag:query -- --scope automation --ticket CTMQ-86 "Orders modal searchable listbox"
 *   npm run rag:query -- --scope general "How does Orders active client filtering work and which ticket added it?"
 *   npm run rag:query -- --scope automation "Temp mandatory fields" --explain --limit 12
 *   npm run rag:query -- --scope planning "Kubernetes pod autoscaling" --json
 */

const fs = require('fs');
const path = require('path');
const { searchBm25 } = require('./bm25-index');
const { loadNamedCorpusAndIndex } = require('./query-corpus');
const { searchVectorCorpus, loadVectorStore } = require('./vector-store');
const { tokenizeQuery } = require('./tokenizer');
const {
  loadStructuralGraph,
  loadTicketsGraph,
  traverseNeighbors,
  extractTicketKeys
} = require('./graph-builder');
const { findAffectedSpecs } = require('./affected-specs');
const { rerankCandidates } = require('./reranker');

const RRF_K = 60;
const TIER_WEIGHTS = {
  anchor: 1.5,
  bm25: 1.0,
  vector: 1.0,
  graph: 0.7
};

const DEFAULT_ABSTAIN_THRESHOLDS = {
  neural: {
    minCeLowLex: 0.02,
    maxLexForCeReject: 0.35,
    zeroLexCe: 0.25,
    zeroLexVec: 0.72,
    weakVec: 0.54,
    weakCe: 0.05
  },
  vectorOnly: {
    zeroLexVec: 0.68,
    lowLex: 0.30,
    lowLexVec: 0.58
  },
  fallback: {
    minLex: 0.25,
    minVec: 0.40
  }
};

const DUPLICATE_COSINE_THRESHOLD = 0.85;

const SCOPE_PROFILES = {
  planning: {
    name: 'planning',
    agent: 'plan-agent',
    label: 'Plan-Scoped Hybrid RAG (Requirements, Prior Tickets & Domain Rules)',
    corpora: ['jira', 'docs'],
    allowedKindsByCorpus: {
      jira: new Set(['jira_ticket', 'jira_subtask', 'test_plan', 'test_case', 'manual_report']),
      docs: new Set(['domain_doc', 'exploration'])
    },
    blockedCorpora: ['code'],
    quotas: {
      jira_ticket: 4,
      domain_doc: 3,
      test_plan: 2,
      test_case: 3,
      manual_report: 2,
      jira_subtask: 1,
      exploration: 2
    }
  },
  automation: {
    name: 'automation',
    agent: 'script-agent',
    label: 'Script-Scoped Hybrid RAG (Code AST, Gotchas, Graph & Duplicate Check)',
    corpora: ['code', 'docs'],
    allowedKindsByCorpus: {
      code: new Set(['class', 'method', 'fixture', 'data', 'util', 'test']),
      docs: new Set(['gotcha', 'domain_doc', 'exploration', 'data_strategy'])
    },
    blockedCorpora: [],
    quotas: {
      class: 4,
      fixture: 2,
      data: 2,
      method: 3,
      test: 4,
      gotcha: 3,
      util: 2,
      domain_doc: 1,
      data_strategy: 1,
      exploration: 2
    }
  },
  general: {
    name: 'general',
    agent: 'general-chat',
    label: 'General-Scoped Unified Hybrid RAG (Jira + Domain Docs + Gotchas + Code AST + Both Graphs)',
    corpora: ['jira', 'docs', 'code'],
    allowedKindsByCorpus: {
      jira: new Set(['jira_ticket', 'jira_subtask', 'test_plan', 'test_case', 'manual_report']),
      docs: new Set(['domain_doc', 'gotcha', 'exploration', 'data_strategy']),
      code: new Set(['class', 'method', 'fixture', 'data', 'util', 'test'])
    },
    blockedCorpora: [],
    quotas: {
      jira_ticket: 2,
      jira_subtask: 1,
      test_plan: 1,
      test_case: 2,
      manual_report: 1,
      domain_doc: 2,
      gotcha: 2,
      data_strategy: 1,
      exploration: 1,
      class: 3,
      method: 2,
      test: 3,
      fixture: 1,
      data: 1,
      util: 1
    }
  }
};

function normalizeScope(rawScope) {
  const s = String(rawScope || 'automation').toLowerCase().trim();
  if (s === 'all' || s === 'chat') return 'general';
  return s;
}

function parseArgs(argv = process.argv.slice(2)) {
  let scope = 'automation';
  let ticket = null;
  let limit = 12;
  let budget = 2600;
  let explain = false;
  let json = false;
  let noRerank = false;
  const queryParts = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--scope' && argv[i + 1]) {
      scope = normalizeScope(argv[i + 1]);
      i++;
    } else if (arg === '--ticket' && argv[i + 1]) {
      ticket = argv[i + 1].toUpperCase();
      i++;
    } else if (arg === '--limit' && argv[i + 1]) {
      limit = parseInt(argv[i + 1], 10) || 12;
      i++;
    } else if (arg === '--budget' && argv[i + 1]) {
      budget = parseInt(argv[i + 1], 10) || 2600;
      i++;
    } else if (arg === '--explain') {
      explain = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--no-rerank') {
      noRerank = true;
    } else {
      queryParts.push(arg);
    }
  }

  return {
    scope,
    ticket,
    limit,
    budget,
    explain,
    json,
    noRerank,
    query: queryParts.join(' ').trim()
  };
}

/**
 * Extracts hard lexical anchors from query + optional `--ticket`:
 *   - Jira ticket keys (CTMQ-86)
 *   - Routes (/api/orders, /orders)
 *   - Exact file paths or PascalCase / camelCase identifiers (OrdersPage, ordersNewModal.spec.ts)
 */
function extractQueryAnchors(query, explicitTicket = null) {
  const tickets = new Set(extractTicketKeys(query));
  if (explicitTicket && /^[A-Z][A-Z0-9]+-\d+$/.test(explicitTicket)) {
    tickets.add(explicitTicket.toUpperCase());
  }

  const routes = new Set();
  const routeRe = /(\/(?:api\/)?[a-zA-Z0-9/_:-]{2,})/g;
  let m;
  while ((m = routeRe.exec(query)) !== null) {
    routes.add(m[1].toLowerCase().replace(/\/+$/, ''));
  }

  const symbols = new Set();
  const symRe = /\b([A-Z][a-zA-Z0-9]*(?:Page|Data|Fixtures?|Cleanup|Client|Spec|Modal|Helper|Config)|[a-z]+[A-Z][a-zA-Z0-9]{2,}|[a-zA-Z0-9._-]+\.(?:spec\.ts|ts|md))\b/g;
  while ((m = symRe.exec(query)) !== null) {
    symbols.add(m[1].toLowerCase());
  }

  return {
    tickets: Array.from(tickets),
    routes: Array.from(routes),
    symbols: Array.from(symbols)
  };
}

/**
 * Tier 1: Deterministic exact anchor matching within allowed scoped chunks.
 */
function runAnchorTier(loadedCorpora, profile, anchors) {
  if (anchors.tickets.length === 0 && anchors.routes.length === 0 && anchors.symbols.length === 0) {
    return [];
  }

  const hits = [];
  for (const corpusName of profile.corpora) {
    const { corpusData } = loadedCorpora[corpusName];
    const allowedKinds = profile.allowedKindsByCorpus[corpusName];

    for (const chunk of corpusData.chunks) {
      if (allowedKinds && !allowedKinds.has(chunk.kind)) continue;

      let score = 0;
      const reasons = [];

      // Ticket anchor match
      for (const key of anchors.tickets) {
        if (chunk.ticketKey && chunk.ticketKey.toUpperCase() === key) {
          score += chunk.kind === 'jira_ticket' || chunk.kind === 'test_plan' || chunk.kind === 'manual_report' ? 12 : 8;
          reasons.push(`ticket:${key}`);
        } else if (
          (chunk.parent && chunk.parent.toUpperCase().includes(key)) ||
          (chunk.name && chunk.name.toUpperCase().includes(key))
        ) {
          score += 9;
          reasons.push(`ref:${key}`);
        }
      }

      // Symbol / file anchor match
      const nameLow = (chunk.name || '').toLowerCase();
      const fileLow = (chunk.file || '').toLowerCase();
      const baseLow = path.basename(fileLow);
      const baseNoExt = baseLow.replace(/\.(?:spec\.ts|ts|js|md)$/, '');
      const isPrimaryKind = chunk.kind === 'class' || chunk.kind === 'util' || chunk.kind === 'data' || chunk.kind === 'test_plan';
      for (const sym of anchors.symbols) {
        if (nameLow === sym) {
          score += 14;
          reasons.push(`symbol:${sym}`);
        } else if (baseLow === sym || baseNoExt === sym || fileLow === sym) {
          score += isPrimaryKind ? 12 : 8;
          reasons.push(`file:${sym}`);
        } else if (fileLow.includes(sym) || nameLow.includes(sym)) {
          score += 6;
          reasons.push(`partial:${sym}`);
        }
      }

      // Route anchor match
      if (anchors.routes.length > 0) {
        const hay = `${chunk.signature || ''}\n${chunk.code || chunk.text || ''}`.toLowerCase();
        for (const r of anchors.routes) {
          if (hay.includes(r)) {
            score += 7;
            reasons.push(`route:${r}`);
          }
        }
      }

      if (score > 0) {
        hits.push({
          corpus: corpusName,
          chunk,
          score,
          reasons
        });
      }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  // Prevent a single large file (e.g., 60-method Page Object or 42-fixture file) from crowding out other anchored files
  const diversified = [];
  const perFile = Object.create(null);
  for (const h of hits) {
    const f = h.chunk.file || h.chunk.id;
    const c = perFile[f] || 0;
    if (c >= 3) continue;
    perFile[f] = c + 1;
    diversified.push(h);
    if (diversified.length >= 30) break;
  }
  return diversified;
}

/**
 * Tier 4: Scoped Knowledge Graph Expansion.
 * Expands 1-hop neighbors of top anchor/BM25/vector seeds using the partition assigned to the scope.
 */
function runGraphTier(scope, seedChunks, anchors, chunkIndexById, chunkIndexByFile) {
  const expanded = [];
  const seen = new Set();

  function addExpanded(chunk, score, reason) {
    if (!chunk || seen.has(chunk.id)) return;
    seen.add(chunk.id);
    expanded.push({ chunk, score, reason });
  }

  if (scope === 'planning') {
    const tGraph = loadTicketsGraph();
    const seedNodeIds = new Set();

    for (const key of anchors.tickets) {
      if (tGraph.nodes[`ticket:${key}`]) seedNodeIds.add(`ticket:${key}`);
    }
    for (const c of seedChunks.slice(0, 8)) {
      if (c.ticketKey && tGraph.nodes[`ticket:${c.ticketKey.toUpperCase()}`]) {
        seedNodeIds.add(`ticket:${c.ticketKey.toUpperCase()}`);
      }
      if (c.module && tGraph.nodes[`module:${c.module}`]) {
        seedNodeIds.add(`module:${c.module}`);
      }
      if (c.kind === 'domain_doc' && tGraph.nodes[`doc:${c.id}`]) {
        seedNodeIds.add(`doc:${c.id}`);
      }
    }

    // Planning scope strictly excludes `spec` nodes!
    const allowedNodeTypes = new Set(['ticket', 'test_plan', 'manual_report', 'domain_doc', 'module']);
    const neighbors = traverseNeighbors(tGraph, Array.from(seedNodeIds), {
      maxHops: 1,
      allowedNodeTypes
    });

    for (const { node, hop, viaRelation } of neighbors.values()) {
      if (hop === 0) continue;
      if (node.chunkId && chunkIndexById.has(node.chunkId)) {
        const chunk = chunkIndexById.get(node.chunkId);
        // Never allow code chunks into planning scope
        if (chunk.corpus === 'code' || chunk.kind === 'gotcha') continue;
        addExpanded(chunk, hop === 1 ? 1.0 : 0.6, `graph:${viaRelation}->${node.type}`);
      }
    }
  } else if (scope === 'general') {
    // General scope: combine Tickets Graph (including spec links) + Structural Graph
    const tGraph = loadTicketsGraph();
    const sGraph = loadStructuralGraph();
    const tSeeds = new Set();
    const sSeeds = new Set();

    for (const key of anchors.tickets) {
      const tId = `ticket:${key}`;
      if (tGraph.nodes[tId]) tSeeds.add(tId);
    }

    for (const c of seedChunks.slice(0, 10)) {
      if (c.ticketKey && tGraph.nodes[`ticket:${c.ticketKey.toUpperCase()}`]) {
        tSeeds.add(`ticket:${c.ticketKey.toUpperCase()}`);
      }
      if (c.module && tGraph.nodes[`module:${c.module}`]) {
        tSeeds.add(`module:${c.module}`);
      }
      if (c.kind === 'domain_doc' && tGraph.nodes[`doc:${c.id}`]) {
        tSeeds.add(`doc:${c.id}`);
      }
      if (c.kind === 'class' && sGraph.nodes[`page:${c.file}`]) {
        sSeeds.add(`page:${c.file}`);
      } else if (c.kind === 'method' && sGraph.nodes[`page:${c.file}`]) {
        const pageNode = sGraph.nodes[`page:${c.file}`];
        sSeeds.add(`page:${c.file}`);
        if (pageNode.chunkId && chunkIndexById.has(pageNode.chunkId)) {
          addExpanded(chunkIndexById.get(pageNode.chunkId), 1.2, 'struct-graph:method_of->page_object');
        }
      } else if (c.kind === 'test') {
        if (sGraph.nodes[`spec:${c.file}`]) sSeeds.add(`spec:${c.file}`);
        if (tGraph.nodes[`spec:${c.file}`]) tSeeds.add(`spec:${c.file}`);
      } else if (c.kind === 'fixture' && sGraph.nodes[`fixture:${c.name}`]) {
        sSeeds.add(`fixture:${c.name}`);
      } else if (c.kind === 'data' && sGraph.nodes[`data:${c.file}`]) {
        sSeeds.add(`data:${c.file}`);
      }
    }

    // 1. Traverse tickets graph (tickets <-> test_plans <-> manual_reports <-> domain_docs <-> specs)
    if (tSeeds.size > 0) {
      const tNeighbors = traverseNeighbors(tGraph, Array.from(tSeeds), { maxHops: 1 });
      for (const { node, hop, viaRelation } of tNeighbors.values()) {
        if (hop === 0) continue;
        if (node.chunkId && chunkIndexById.has(node.chunkId)) {
          addExpanded(chunkIndexById.get(node.chunkId), 1.05, `ticket-graph:${viaRelation}->${node.type}`);
        } else if (node.type === 'spec' && node.file) {
          if (sGraph.nodes[`spec:${node.file}`]) sSeeds.add(`spec:${node.file}`);
          const specChunks = chunkIndexByFile.get(node.file) || [];
          for (const sc of specChunks.slice(0, 2)) {
            addExpanded(sc, 1.1, `ticket-graph:${viaRelation}->spec`);
          }
        }
      }
    }

    // 2. Traverse structural graph (pages <-> specs <-> fixtures <-> test-data)
    if (sSeeds.size > 0) {
      const sNeighbors = traverseNeighbors(sGraph, Array.from(sSeeds), { maxHops: 1 });
      for (const { node, hop, viaRelation } of sNeighbors.values()) {
        if (hop === 0) continue;
        if (node.chunkId && chunkIndexById.has(node.chunkId)) {
          addExpanded(chunkIndexById.get(node.chunkId), 1.0, `struct-graph:${viaRelation}->${node.type}`);
        } else if (node.type === 'spec' && Array.isArray(node.chunkIds)) {
          for (const cid of node.chunkIds.slice(0, 2)) {
            if (chunkIndexById.has(cid)) {
              addExpanded(chunkIndexById.get(cid), 0.9, `struct-graph:${viaRelation}->spec`);
            }
          }
        }
      }
    }
  } else {
    // Automation scope: Structural Graph + Ticket-to-Spec links
    const sGraph = loadStructuralGraph();
    const tGraph = loadTicketsGraph();
    const seedNodeIds = new Set();

    // 1. Ticket-to-Spec traceability links from tickets graph (when ticket anchors exist)
    for (const key of anchors.tickets) {
      const tId = `ticket:${key}`;
      for (const out of tGraph.adjacency[tId] || []) {
        if (out.relation === 'verified_by_spec' && tGraph.nodes[out.to]) {
          const specFile = tGraph.nodes[out.to].file;
          if (sGraph.nodes[`spec:${specFile}`]) {
            seedNodeIds.add(`spec:${specFile}`);
          }
          const specChunks = chunkIndexByFile.get(specFile) || [];
          for (const sc of specChunks.slice(0, 3)) {
            addExpanded(sc, 1.3, `ticket-graph:${key}->verified_by_spec`);
          }
        }
      }
    }

    // 2. Seed structural nodes from top code chunks
    for (const c of seedChunks.slice(0, 8)) {
      if (c.kind === 'class' && sGraph.nodes[`page:${c.file}`]) {
        seedNodeIds.add(`page:${c.file}`);
      } else if (c.kind === 'method' && sGraph.nodes[`page:${c.file}`]) {
        const pageNode = sGraph.nodes[`page:${c.file}`];
        seedNodeIds.add(`page:${c.file}`);
        // Explicitly surface the parent Page Object class chunk when one of its methods is a top seed
        if (pageNode.chunkId && chunkIndexById.has(pageNode.chunkId)) {
          addExpanded(chunkIndexById.get(pageNode.chunkId), 1.25, 'struct-graph:method_of->page_object');
        }
      } else if (c.kind === 'test' && sGraph.nodes[`spec:${c.file}`]) {
        seedNodeIds.add(`spec:${c.file}`);
      } else if (c.kind === 'fixture' && sGraph.nodes[`fixture:${c.name}`]) {
        seedNodeIds.add(`fixture:${c.name}`);
      } else if (c.kind === 'data' && sGraph.nodes[`data:${c.file}`]) {
        seedNodeIds.add(`data:${c.file}`);
      }
    }

    const neighbors = traverseNeighbors(sGraph, Array.from(seedNodeIds), { maxHops: 1 });
    for (const { node, hop, viaRelation } of neighbors.values()) {
      if (hop === 0) continue;
      if (node.chunkId && chunkIndexById.has(node.chunkId)) {
        addExpanded(chunkIndexById.get(node.chunkId), 1.0, `struct-graph:${viaRelation}->${node.type}`);
      } else if (node.type === 'spec' && Array.isArray(node.chunkIds)) {
        for (const cid of node.chunkIds.slice(0, 2)) {
          if (chunkIndexById.has(cid)) {
            addExpanded(chunkIndexById.get(cid), 0.9, `struct-graph:${viaRelation}->spec`);
          }
        }
      }
    }
  }

  expanded.sort((a, b) => b.score - a.score);
  return expanded.slice(0, 25);
}

/**
 * Estimates rough LLM tokens for token-budgeted context packing (~4 chars/token).
 */
function estimateTokens(str) {
  return Math.ceil(String(str || '').length / 4);
}

/**
 * Formats one chunk summary line-block for the token-budgeted RAG packet.
 */
function formatChunkPacketBlock(item, explain = false) {
  const { chunk } = item;
  const lines = [];
  const scoreBadge = `[score:${item.finalScore.toFixed(3)} | rrf:${item.rrfScore.toFixed(4)}${
    item.rerankProb !== undefined ? ` | ce:${item.rerankProb.toFixed(3)}` : ''
  }${item.vectorScore ? ` | vec:${item.vectorScore.toFixed(3)}` : ''}]`;

  if (chunk.corpus === 'code') {
    if (chunk.kind === 'class') {
      lines.push(`  • ${scoreBadge} ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
      if (chunk.properties?.length) {
        lines.push(`    Properties (${chunk.properties.length}): ${chunk.properties.slice(0, 20).join(', ')}`);
      }
      if (chunk.methodsSummary?.length) {
        const ms = chunk.methodsSummary
          .slice(0, 20)
          .map(m => `${m.signature} [L${m.startLine}-${m.endLine}]`)
          .join('; ');
        lines.push(`    Methods (${chunk.methodsSummary.length}): ${ms}`);
      }
    } else if (chunk.kind === 'method') {
      lines.push(`  • ${scoreBadge} [${chunk.parent}] ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
      if (chunk.locatorsUsed?.length) {
        lines.push(`    Locators: ${chunk.locatorsUsed.slice(0, 8).join(', ')}`);
      }
    } else if (chunk.kind === 'test') {
      lines.push(`  • ${scoreBadge} [${chunk.parent}] "${chunk.name}"`);
      lines.push(`    File: ${chunk.file}:${chunk.startLine}-${chunk.endLine} | Fixtures: ${chunk.fixtures?.join(', ') || 'none'}`);
    } else {
      lines.push(`  • ${scoreBadge} [${chunk.kind}] ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
    }
  } else if (chunk.corpus === 'jira') {
    if (chunk.kind === 'jira_ticket' || chunk.kind === 'jira_subtask') {
      lines.push(`  • ${scoreBadge} ${chunk.signature} [module:${chunk.module}]`);
      const snippet = (chunk.text || '').replace(/\s+/g, ' ').trim().slice(0, 220);
      if (snippet) lines.push(`    Excerpt: ${snippet}${chunk.text.length > 220 ? '…' : ''}`);
      if (chunk.linkedIssues?.length) lines.push(`    Linked: ${chunk.linkedIssues.join(', ')}`);
    } else if (chunk.kind === 'test_case') {
      lines.push(`  • ${scoreBadge} ${chunk.signature} (${chunk.file}:L${chunk.startLine})`);
    } else {
      lines.push(`  • ${scoreBadge} ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`);
    }
  } else {
    // docs corpus
    lines.push(
      `  • ${scoreBadge} [${chunk.kind}|${chunk.evidenceTier || 'Active'}] ${chunk.signature} (${chunk.file}:${chunk.startLine}-${chunk.endLine})`
    );
    const snippet = (chunk.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (snippet) lines.push(`    Summary: ${snippet}${chunk.text.length > 200 ? '…' : ''}`);
  }

  if (explain) {
    const tiers = [];
    if (item.ranks.anchor) tiers.push(`anchor#${item.ranks.anchor}(${item.anchorReasons.join(',')})`);
    if (item.ranks.bm25) tiers.push(`bm25#${item.ranks.bm25}(${item.bm25Score.toFixed(2)})`);
    if (item.ranks.vector) tiers.push(`vec#${item.ranks.vector}(${item.vectorScore.toFixed(3)})`);
    if (item.ranks.graph) tiers.push(`graph#${item.ranks.graph}(${item.graphReason})`);
    lines.push(`    ↳ Tiers: ${tiers.join(' | ')}`);
  }

  return lines.join('\n');
}

/**
 * Calibrated ABSTAIN Gate: determines whether retrieved evidence genuinely grounds the query.
 */
function evaluateAbstainGate({
  query,
  results,
  queryTokens,
  hasAnchorMatch,
  vectorProvider,
  rerankerProvider,
  noRerank,
  abstainThresholds = null
}) {
  const th = {
    neural: { ...DEFAULT_ABSTAIN_THRESHOLDS.neural, ...(abstainThresholds?.neural || {}) },
    vectorOnly: { ...DEFAULT_ABSTAIN_THRESHOLDS.vectorOnly, ...(abstainThresholds?.vectorOnly || {}) },
    fallback: { ...DEFAULT_ABSTAIN_THRESHOLDS.fallback, ...(abstainThresholds?.fallback || {}) }
  };

  if (!results || results.length === 0) {
    return {
      abstain: true,
      reason: 'Zero candidate chunks matched in the scoped corpora.',
      metrics: {
        lexicalCoverage: 0,
        matchedQueryTerms: [],
        missingQueryTerms: queryTokens,
        topBm25Score: 0,
        topVectorSim: 0,
        topRerankProb: 0,
        hasAnchorMatch: false
      }
    };
  }

  const topWindow = results.slice(0, 5);
  const topBm25Score = Math.max(...topWindow.map(r => r.bm25Score || 0), 0);
  const topVectorSim = Math.max(...topWindow.map(r => r.vectorScore || 0), 0);
  const topRerankProb = Math.max(...topWindow.map(r => r.rerankProb || 0), 0);

  // Compute unique query token coverage across top 5 retrieved chunks
  const uniqueTokens = Array.from(new Set(queryTokens));
  const matchedSet = new Set();
  for (const r of topWindow) {
    if (Array.isArray(r.bm25MatchedTerms)) {
      for (const mt of r.bm25MatchedTerms) matchedSet.add(mt.term);
    }
    const blob = `${r.chunk.name || ''} ${r.chunk.signature || ''} ${r.chunk.text || r.chunk.code || ''}`.toLowerCase();
    for (const tok of uniqueTokens) {
      if (tok.length >= 3 && blob.includes(tok)) matchedSet.add(tok);
    }
  }

  const matchedQueryTerms = uniqueTokens.filter(t => matchedSet.has(t));
  const missingQueryTerms = uniqueTokens.filter(t => !matchedSet.has(t));
  const lexicalCoverage =
    uniqueTokens.length > 0 ? Math.round((matchedQueryTerms.length / uniqueTokens.length) * 1000) / 1000 : 0;

  const isNeuralVec = vectorProvider && vectorProvider !== 'hash-fallback' && vectorProvider !== 'none';
  const isNeuralRerank = !noRerank && rerankerProvider && rerankerProvider !== 'heuristic-fallback' && rerankerProvider !== 'none';

  let abstain = false;
  let reason = 'Grounded in scoped corpus evidence.';

  if (!hasAnchorMatch) {
    if (isNeuralVec && isNeuralRerank) {
      // Neural-calibrated dual-signal gate (prevents false abstains on paraphrases AND blocks OOD queries)
      if (topRerankProb < th.neural.minCeLowLex && lexicalCoverage < th.neural.maxLexForCeReject) {
        abstain = true;
        reason = `Cross-encoder rejected all top hits (ce=${topRerankProb.toFixed(3)}) with low lexical coverage (${(lexicalCoverage * 100).toFixed(0)}%).`;
      } else if (lexicalCoverage === 0 && topRerankProb < th.neural.zeroLexCe && topVectorSim < th.neural.zeroLexVec) {
        abstain = true;
        reason = `Zero lexical term match (0/${uniqueTokens.length}) and weak semantic/rerank confidence (vec=${topVectorSim.toFixed(3)}, ce=${topRerankProb.toFixed(3)}).`;
      } else if (topVectorSim < th.neural.weakVec && topRerankProb < th.neural.weakCe) {
        abstain = true;
        reason = `Weak semantic similarity (vec=${topVectorSim.toFixed(3)}) and cross-encoder confidence (ce=${topRerankProb.toFixed(3)}).`;
      }
    } else if (isNeuralVec) {
      if (lexicalCoverage === 0 && topVectorSim < th.vectorOnly.zeroLexVec) {
        abstain = true;
        reason = `Zero lexical match and low vector similarity (${topVectorSim.toFixed(3)} < ${th.vectorOnly.zeroLexVec}).`;
      } else if (lexicalCoverage < th.vectorOnly.lowLex && topVectorSim < th.vectorOnly.lowLexVec) {
        abstain = true;
        reason = `Insufficient lexical (${(lexicalCoverage * 100).toFixed(0)}%) and vector (${topVectorSim.toFixed(3)}) grounding.`;
      }
    } else {
      // Hash-fallback calibration: require >=25% lexical coverage unless vector cosine is strong
      if (lexicalCoverage < th.fallback.minLex && topVectorSim < th.fallback.minVec) {
        abstain = true;
        reason = `Low lexical coverage (${(lexicalCoverage * 100).toFixed(0)}%) and weak fallback vector similarity (vec=${topVectorSim.toFixed(3)}).`;
      } else if (lexicalCoverage === 0 && topBm25Score === 0) {
        abstain = true;
        reason = 'Zero lexical matches found in scoped corpora.';
      }
    }
  }

  return {
    abstain,
    reason,
    metrics: {
      lexicalCoverage,
      matchedQueryTerms,
      missingQueryTerms,
      topBm25Score: Math.round(topBm25Score * 100) / 100,
      topVectorSim: Math.round(topVectorSim * 1000) / 1000,
      topRerankProb: Math.round(topRerankProb * 1000) / 1000,
      hasAnchorMatch
    }
  };
}

/**
 * Selects kind-balanced top-K hits while respecting token budget.
 */
function selectBudgetedResults(ranked, profile, { limit, budget, explain }) {
  const quotas = profile.quotas || {};
  const maxPerFilePass1 = 2;
  const picked = [];
  const seen = new Set();
  const kindCounts = Object.create(null);
  const fileCounts = Object.create(null);
  let tokensUsed = 0;

  // Pass 1: Respect per-kind caps & per-file diversity (max 2 chunks/file) for balanced coverage.
  // Allow a Page Object `class` outline chunk its own per-file slot so its own `method` chunks
  // never crowd out the parent class outline.
  for (const item of ranked) {
    if (picked.length >= limit) break;
    const cap = quotas[item.chunk.kind] ?? 3;
    const cur = kindCounts[item.chunk.kind] || 0;
    if (cur >= cap) continue;
    const fileKey = item.chunk.kind === 'class'
      ? `${item.chunk.file || item.chunk.id}::class`
      : (item.chunk.file || item.chunk.id);
    const fCur = fileCounts[fileKey] || 0;
    if (fCur >= maxPerFilePass1) continue;

    const est = estimateTokens(formatChunkPacketBlock(item, explain));
    if (picked.length > 0 && tokensUsed + est > budget) continue;

    picked.push(item);
    seen.add(item.chunk.id);
    kindCounts[item.chunk.kind] = cur + 1;
    fileCounts[fileKey] = fCur + 1;
    tokensUsed += est;
  }

  // Pass 2: Fill remaining slots up to `limit` & `budget`
  for (const item of ranked) {
    if (picked.length >= limit) break;
    if (seen.has(item.chunk.id)) continue;

    const est = estimateTokens(formatChunkPacketBlock(item, explain));
    if (picked.length > 0 && tokensUsed + est > budget) continue;

    picked.push(item);
    seen.add(item.chunk.id);
    tokensUsed += est;
  }

  return { picked, tokensUsed };
}

/**
 * Executes a full Role-Scoped Hybrid RAG query and returns a structured result packet.
 */
async function runHybridRagQuery(options = {}) {
  const start = Date.now();
  const {
    query = '',
    scope = 'automation',
    ticket = null,
    limit = 12,
    budget = 2600,
    explain = false,
    noRerank = false,
    tierWeights = null,
    abstainThresholds = null
  } = options;

  const normalizedScope = normalizeScope(scope);
  const activeWeights = { ...TIER_WEIGHTS, ...(tierWeights || {}) };

  const profile = SCOPE_PROFILES[normalizedScope];
  if (!profile) {
    throw new Error(`Unknown --scope "${scope}". Expected: planning | automation | general.`);
  }
  if (!query || !query.trim()) {
    throw new Error('Query string cannot be empty.');
  }

  // 1. Load ONLY corpora permitted by this role scope (hard mechanical isolation!)
  const loadedCorpora = Object.create(null);
  const chunkIndexById = new Map();
  const chunkIndexByFile = new Map();

  for (const corpusName of profile.corpora) {
    const loaded = loadNamedCorpusAndIndex(corpusName);
    loadedCorpora[corpusName] = loaded;
    const allowedKinds = profile.allowedKindsByCorpus[corpusName];
    for (const chunk of loaded.corpusData.chunks) {
      if (allowedKinds && !allowedKinds.has(chunk.kind)) continue;
      chunkIndexById.set(chunk.id, chunk);
      if (chunk.file) {
        if (!chunkIndexByFile.has(chunk.file)) chunkIndexByFile.set(chunk.file, []);
        chunkIndexByFile.get(chunk.file).push(chunk);
      }
    }
  }

  const anchors = extractQueryAnchors(query, ticket);
  const queryTokens = tokenizeQuery(query);

  // Candidate accumulator keyed by chunk.id
  const candidates = new Map();
  function ensureCandidate(chunk) {
    if (!candidates.has(chunk.id)) {
      candidates.set(chunk.id, {
        chunk,
        evidenceWeight: typeof chunk.evidenceWeight === 'number' ? chunk.evidenceWeight : 1.0,
        anchorScore: 0,
        anchorReasons: [],
        bm25Score: 0,
        bm25MatchedTerms: [],
        vectorScore: 0,
        graphScore: 0,
        graphReason: null,
        ranks: { anchor: null, bm25: null, vector: null, graph: null },
        rrfScore: 0
      });
    }
    return candidates.get(chunk.id);
  }

  // 2. Tier 1 — Anchor Exact Match
  const anchorHits = runAnchorTier(loadedCorpora, profile, anchors);
  anchorHits.forEach((h, idx) => {
    const c = ensureCandidate(h.chunk);
    c.anchorScore = h.score;
    c.anchorReasons = h.reasons;
    c.ranks.anchor = idx + 1;
  });

  // 3. Tier 2 — BM25F Lexical Search across scoped corpora
  const allBm25Hits = [];
  const perCorpusBm25Cap = profile.corpora.length >= 3 ? 20 : 40;
  for (const corpusName of profile.corpora) {
    const { corpusData, bm25Index } = loadedCorpora[corpusName];
    const allowedKinds = profile.allowedKindsByCorpus[corpusName];
    const out = searchBm25(bm25Index, query, { limit: 40 });
    const corpusHits = [];
    for (const r of out.results) {
      const chunk = corpusData.chunks[r.idx];
      if (!chunk || (allowedKinds && !allowedKinds.has(chunk.kind))) continue;
      corpusHits.push({ chunk, score: r.score, matchedTerms: r.matchedTerms || [] });
    }
    // For multi-corpus general scope, rank within each corpus so long Jira prose doesn't crowd out AST code/docs
    if (profile.corpora.length >= 3) {
      corpusHits.slice(0, perCorpusBm25Cap).forEach((h, idx) => {
        const c = ensureCandidate(h.chunk);
        if (h.score > c.bm25Score) {
          c.bm25Score = h.score;
          c.bm25MatchedTerms = h.matchedTerms;
        }
        if (!c.ranks.bm25 || idx + 1 < c.ranks.bm25) c.ranks.bm25 = idx + 1;
      });
    }
    allBm25Hits.push(...corpusHits.slice(0, perCorpusBm25Cap));
  }
  allBm25Hits.sort((a, b) => b.score - a.score);
  if (profile.corpora.length < 3) {
    allBm25Hits.slice(0, 40).forEach((h, idx) => {
      const c = ensureCandidate(h.chunk);
      if (h.score > c.bm25Score) {
        c.bm25Score = h.score;
        c.bm25MatchedTerms = h.matchedTerms;
      }
      if (!c.ranks.bm25) c.ranks.bm25 = idx + 1;
    });
  }

  // 4. Tier 3 — Local int8 Vector Semantic Search (queryTimeNetworkCall: false)
  const allVecHits = [];
  const perCorpusVecCap = profile.corpora.length >= 3 ? 20 : 40;
  let vectorProvider = 'none';
  for (const corpusName of profile.corpora) {
    const store = loadVectorStore(corpusName);
    if (!store) continue;
    const { corpusData } = loadedCorpora[corpusName];
    const allowedKinds = profile.allowedKindsByCorpus[corpusName];
    try {
      const vecOut = await searchVectorCorpus(corpusName, corpusData, query, { limit: 40 });
      vectorProvider = vecOut.provider;
      const corpusVecHits = [];
      for (const r of vecOut.results) {
        if (!r.chunk || (allowedKinds && !allowedKinds.has(r.chunk.kind))) continue;
        corpusVecHits.push({ chunk: r.chunk, score: r.score });
      }
      if (profile.corpora.length >= 3) {
        corpusVecHits.slice(0, perCorpusVecCap).forEach((h, idx) => {
          const c = ensureCandidate(h.chunk);
          if (h.score > c.vectorScore) c.vectorScore = h.score;
          if (!c.ranks.vector || idx + 1 < c.ranks.vector) c.ranks.vector = idx + 1;
        });
      }
      allVecHits.push(...corpusVecHits.slice(0, perCorpusVecCap));
    } catch {
      // If vector provider mismatch occurs before rebuild, degrade cleanly to BM25+Anchor+Graph
    }
  }
  allVecHits.sort((a, b) => b.score - a.score);
  if (profile.corpora.length < 3) {
    allVecHits.slice(0, 40).forEach((h, idx) => {
      const c = ensureCandidate(h.chunk);
      if (h.score > c.vectorScore) c.vectorScore = h.score;
      if (!c.ranks.vector) c.ranks.vector = idx + 1;
    });
  }

  // 5. Tier 4 — Knowledge Graph Expansion from top seeds
  const seedChunks = [
    ...anchorHits.slice(0, 4).map(h => h.chunk),
    ...allBm25Hits.slice(0, 4).map(h => h.chunk),
    ...allVecHits.slice(0, 4).map(h => h.chunk)
  ];
  const graphHits = runGraphTier(normalizedScope, seedChunks, anchors, chunkIndexById, chunkIndexByFile);
  graphHits.forEach((h, idx) => {
    const c = ensureCandidate(h.chunk);
    c.graphScore = h.score;
    c.graphReason = h.reason;
    if (!c.ranks.graph) c.ranks.graph = idx + 1;
  });

  // 6. Reciprocal Rank Fusion (k = 60) + Evidence Tiering
  const fusedList = [];
  for (const cand of candidates.values()) {
    let rrf = 0;
    if (cand.ranks.anchor) rrf += activeWeights.anchor / (RRF_K + cand.ranks.anchor);
    if (cand.ranks.bm25) rrf += activeWeights.bm25 / (RRF_K + cand.ranks.bm25);
    if (cand.ranks.vector) rrf += activeWeights.vector / (RRF_K + cand.ranks.vector);
    if (cand.ranks.graph) rrf += activeWeights.graph / (RRF_K + cand.ranks.graph);
    cand.rrfScore = Math.round(rrf * cand.evidenceWeight * 100000) / 100000;
    cand.finalScore = cand.rrfScore;
    fusedList.push(cand);
  }
  fusedList.sort((a, b) => b.rrfScore - a.rrfScore);

  // 7. Second-Pass Cross-Encoder Reranking on top 30 RRF candidates (scaled for 1,900+ chunks)
  let rerankPool = fusedList.slice(0, 30);
  if (normalizedScope === 'automation') {
    // Guarantee graph-linked parent Page Object `class` outlines enter the cross-encoder pool
    // even when many spec/method chunks share high BM25+vector overlap.
    const poolIds = new Set(rerankPool.map(c => c.chunk.id));
    const graphClassCands = fusedList
      .filter(c => c.chunk.kind === 'class' && c.ranks.graph && !poolIds.has(c.chunk.id))
      .slice(0, 4);
    if (graphClassCands.length > 0) {
      rerankPool = [...rerankPool.slice(0, 30 - graphClassCands.length), ...graphClassCands];
    }
  }
  if (profile.corpora.length >= 3) {
    // Ensure balanced 3-corpus representation (jira + docs + code) in the cross-encoder pool
    const balanced = [];
    const seenIds = new Set();
    const perCorpusMin = 10;
    for (const corpusName of profile.corpora) {
      const slice = fusedList.filter(c => c.chunk.corpus === corpusName).slice(0, perCorpusMin);
      for (const item of slice) {
        if (!seenIds.has(item.chunk.id)) {
          seenIds.add(item.chunk.id);
          balanced.push(item);
        }
      }
    }
    for (const item of fusedList) {
      if (balanced.length >= 30) break;
      if (!seenIds.has(item.chunk.id)) {
        seenIds.add(item.chunk.id);
        balanced.push(item);
      }
    }
    rerankPool = balanced.slice(0, 30);
  }
  let rerankerProvider = 'disabled';
  let rankedCandidates = rerankPool;

  if (!noRerank && rerankPool.length > 0) {
    const rerankOut = await rerankCandidates(query, rerankPool, { allowDownload: false });
    rerankerProvider = rerankOut.provider;
    rankedCandidates = rerankOut.results;
  }

  // 8. Token-Budgeted Kind-Balanced Selection
  const { picked, tokensUsed } = selectBudgetedResults(rankedCandidates, profile, {
    limit,
    budget,
    explain
  });

  // 9. Semantic Duplicate Alerts (cosine >= 0.85)
  const duplicateTargetKinds =
    normalizedScope === 'planning'
      ? new Set(['test_case'])
      : normalizedScope === 'general'
        ? new Set(['test', 'test_case'])
        : new Set(['test']);
  const duplicateAlerts = allVecHits
    .filter(h => duplicateTargetKinds.has(h.chunk.kind) && h.score >= DUPLICATE_COSINE_THRESHOLD)
    .slice(0, 5)
    .map(h => ({
      id: h.chunk.id,
      name: h.chunk.name,
      file: h.chunk.file,
      startLine: h.chunk.startLine,
      endLine: h.chunk.endLine,
      cosine: h.score
    }));

  // 10. Automation/General-scope affected specs summary (from top matched Page Objects / Tickets)
  let impactedSpecs = null;
  if (normalizedScope === 'automation' || normalizedScope === 'general') {
    const pageFiles = picked
      .filter(p => p.chunk.kind === 'class' && p.chunk.file?.startsWith('pages/'))
      .map(p => p.chunk.file);
    if (pageFiles.length > 0 || anchors.tickets.length > 0) {
      impactedSpecs = findAffectedSpecs({ files: pageFiles, tickets: anchors.tickets });
    }
  }

  // 11. Calibrated ABSTAIN Gate
  const gate = evaluateAbstainGate({
    query,
    results: picked,
    queryTokens,
    hasAnchorMatch: anchorHits.length > 0,
    vectorProvider,
    rerankerProvider,
    noRerank,
    abstainThresholds
  });

  return {
    scope: profile.name,
    agent: profile.agent,
    label: profile.label,
    query,
    ticket: anchors.tickets[0] || null,
    abstain: gate.abstain,
    abstainReason: gate.reason,
    grounding: gate.metrics,
    providers: {
      bm25: 'bm25f-v1.2',
      vector: vectorProvider,
      reranker: rerankerProvider,
      queryTimeNetworkCall: false
    },
    counts: {
      candidatesFused: fusedList.length,
      reranked: rerankPool.length,
      returned: picked.length,
      estimatedTokens: tokensUsed,
      tokenBudget: budget
    },
    duplicateAlerts,
    impactedSpecs,
    results: picked,
    elapsedMs: Date.now() - start
  };
}

/**
 * Renders the human/agent-readable Role-Scoped Hybrid RAG Packet.
 */
function renderRagPacket(packet, explain = false) {
  console.log(`\n🧠 ${packet.label}`);
  console.log(`   Query: "${packet.query}"${packet.ticket ? ` | Anchor Ticket: ${packet.ticket}` : ''}`);
  console.log(
    `   Engines: BM25F + ${packet.providers.vector} (int8) + Graph + ${packet.providers.reranker} ` +
    `| ${packet.counts.returned} hits (~${packet.counts.estimatedTokens}/${packet.counts.tokenBudget} tokens) in ${packet.elapsedMs}ms`
  );
  console.log('='.repeat(82));

  // Calibrated ABSTAIN Banner
  if (packet.abstain) {
    console.log('\n## ABSTAIN - THIS PACKET IS NOT GROUNDED');
    console.log(`> Reason: ${packet.abstainReason}`);
    console.log(
      `> Grounding Metrics: lexicalCoverage=${(packet.grounding.lexicalCoverage * 100).toFixed(0)}% ` +
      `| topBM25=${packet.grounding.topBm25Score} | topVector=${packet.grounding.topVectorSim} ` +
      `| topRerank=${packet.grounding.topRerankProb}`
    );
    if (packet.grounding.missingQueryTerms.length > 0) {
      console.log(`> Unmatched Query Terms: ${packet.grounding.missingQueryTerms.join(', ')}`);
    }
    console.log(
      `> Action Required: Do NOT invent requirements, business rules, or locators from guesswork. ` +
      `Invoke read-only \`explorer-agent\` (for live UI/API fact-checking into \`context_docs/explorations/\`) or \`manual-qa-agent\`, refine query keywords, or ask the user.`
    );
    console.log('='.repeat(82) + '\n');
    return;
  }

  // Semantic Duplicate Alerts
  if (packet.duplicateAlerts.length > 0) {
    console.log(`\n🚨 POTENTIAL SEMANTIC DUPLICATES (cosine >= ${DUPLICATE_COSINE_THRESHOLD}):`);
    for (const dup of packet.duplicateAlerts) {
      console.log(`  • [cos:${dup.cosine.toFixed(3)}] "${dup.name}" (${dup.file}:L${dup.startLine})`);
    }
  }

  // Group results cleanly by role category
  if (packet.scope === 'planning') {
    const groups = [
      { title: '🎫 RELATED JIRA TICKETS (⚠️ REQUIREMENT INPUT — not proven runtime behavior):', kinds: ['jira_ticket', 'jira_subtask'] },
      { title: '📖 DOMAIN KNOWLEDGE RULES (context_docs/application_knowledge.md):', kinds: ['domain_doc', 'exploration'] },
      { title: '📋 EXISTING TEST PLANS & SCENARIOS (Cross-Ticket Deduplication):', kinds: ['test_plan', 'test_case'] },
      { title: '🔎 OBSERVED MANUAL QA REPORTS (Live Staging Evidence):', kinds: ['manual_report'] }
    ];
    for (const g of groups) {
      const items = packet.results.filter(r => g.kinds.includes(r.chunk.kind));
      if (items.length === 0) continue;
      console.log(`\n${g.title}`);
      for (const item of items) console.log(formatChunkPacketBlock(item, explain));
    }
  } else if (packet.scope === 'general') {
    const groups = [
      { title: '🎫 RELATED JIRA TICKETS (⚠️ REQUIREMENT INPUT):', kinds: ['jira_ticket', 'jira_subtask'] },
      { title: '📋 TEST PLANS, CASES & MANUAL QA REPORTS:', kinds: ['test_plan', 'test_case', 'manual_report'] },
      { title: '📖 DOMAIN RULES, DATA STRATEGY & GOTCHAS:', kinds: ['domain_doc', 'data_strategy', 'gotcha', 'exploration'] },
      { title: '📦 PAGE OBJECT CLASSES (AST Outline — Use StartLine/EndLine):', kinds: ['class'] },
      { title: '🔌 FIXTURES & ⚙️ MATCHED METHODS:', kinds: ['fixture', 'method'] },
      { title: '🗂️ TEST DATA & UTILITIES:', kinds: ['data', 'util'] },
      { title: '🧪 EXISTING AUTOMATED TESTS:', kinds: ['test'] }
    ];
    for (const g of groups) {
      const items = packet.results.filter(r => g.kinds.includes(r.chunk.kind));
      if (items.length === 0) continue;
      console.log(`\n${g.title}`);
      for (const item of items) console.log(formatChunkPacketBlock(item, explain));
    }

    if (packet.impactedSpecs && packet.impactedSpecs.allSpecs.length > 0) {
      console.log(`\n🕸️ GRAPH-LINKED AFFECTED SPECS (${packet.impactedSpecs.allSpecs.length}):`);
      console.log(`  • ${packet.impactedSpecs.allSpecs.join(', ')}`);
    }
  } else {
    const groups = [
      { title: '📦 PAGE OBJECT CLASSES (Full AST Outline — Use StartLine/EndLine):', kinds: ['class'] },
      { title: '🔌 CUSTOM FIXTURES:', kinds: ['fixture'] },
      { title: '⚙️ MATCHED METHODS:', kinds: ['method'] },
      { title: '🗂️ TEST DATA & UTILITIES:', kinds: ['data', 'util'] },
      { title: '🧪 EXISTING AUTOMATED SCENARIOS (Deduplication Check):', kinds: ['test'] },
      { title: '🧭 PRACTICAL QA TEST DATA STRATEGY (context_docs/test_data_strategy.md):', kinds: ['data_strategy'] },
      { title: '⚠️ APP GOTCHAS, EXPLORATIONS & DOMAIN NOTES:', kinds: ['gotcha', 'exploration', 'domain_doc'] }
    ];
    for (const g of groups) {
      const items = packet.results.filter(r => g.kinds.includes(r.chunk.kind));
      if (items.length === 0) continue;
      console.log(`\n${g.title}`);
      for (const item of items) console.log(formatChunkPacketBlock(item, explain));
    }

    if (packet.impactedSpecs && packet.impactedSpecs.allSpecs.length > 0) {
      console.log(`\n🕸️ GRAPH-LINKED AFFECTED SPECS (${packet.impactedSpecs.allSpecs.length}):`);
      console.log(`  • ${packet.impactedSpecs.allSpecs.join(', ')}`);
    }
  }

  console.log(
    `\n✅ GROUNDED (lexicalCoverage=${(packet.grounding.lexicalCoverage * 100).toFixed(0)}% ` +
    `| topBM25=${packet.grounding.topBm25Score} | topVec=${packet.grounding.topVectorSim} ` +
    `| topCE=${packet.grounding.topRerankProb})`
  );
  console.log('💡 TIP: Do NOT read full files (#L1-end). Use StartLine/EndLine ranges shown above.');
  console.log('='.repeat(82) + '\n');
}

async function runCli() {
  const args = parseArgs();
  if (!args.query) {
    console.error(
      '❌ Error: Please provide a search query.\n' +
      'Usage: npm run rag:query -- --scope <planning|automation|general> "<query>" [--ticket CTMQ-XX] [--limit 12] [--budget 2600] [--explain] [--json] [--no-rerank]'
    );
    process.exit(1);
  }

  const packet = await runHybridRagQuery(args);

  // Emit live Hybrid RAG telemetry to QA-SDLC Dashboard when running against a real ticket
  if (args.ticket && process.env.CTMQ_DISABLE_RAG_TELEMETRY !== '1') {
    try {
      const { emitEvent } = require('../telemetry/emit');
      const isPlanning = packet.scope === 'planning';
      const status = packet.abstain ? 'skipped' : 'passed';
      const provStr = `${packet.providers.vector} + ${packet.providers.reranker}`;
      const dupCount = (packet.duplicateAlerts || []).length;
      const topNames = (packet.results || [])
        .slice(0, 3)
        .map(r => r.chunk.name || r.chunk.id)
        .join(', ');
      const msg = packet.abstain
        ? `Hybrid RAG (${packet.scope}) ABSTAINED [${provStr}] — ${packet.abstainReason}`
        : `Hybrid RAG (${packet.scope}) [${provStr}] → ${packet.results.length} grounded hits` +
          (dupCount > 0 ? ` (${dupCount} dup alert${dupCount > 1 ? 's' : ''})` : '') +
          (topNames ? ` | Top: ${topNames.slice(0, 120)}` : '');
      const topHitsMeta = (packet.results || []).slice(0, 5).map(r => ({
        name: (r.chunk.name || r.chunk.id || '').slice(0, 80),
        kind: r.chunk.kind || '',
        corpus: r.chunk.corpus || '',
        file: r.chunk.file || '',
        startLine: r.chunk.startLine || null,
        endLine: r.chunk.endLine || null,
        finalScore: Number((r.finalScore || 0).toFixed(4)),
        bm25Score: Number((r.bm25Score || 0).toFixed(3)),
        vectorScore: Number((r.vectorScore || 0).toFixed(3)),
        rerankProb: r.rerankProb !== undefined && r.rerankProb !== null ? Number(r.rerankProb.toFixed(3)) : null
      }));
      emitEvent({
        ticket: args.ticket,
        agent: isPlanning ? 'plan-agent' : packet.scope === 'general' ? 'general-chat' : 'script-agent',
        stage: isPlanning ? 'DEFINE' : 'BUILD',
        step: isPlanning ? 'rag-plan-query' : packet.scope === 'general' ? 'rag-general-query' : 'corpus-query',
        status,
        duration: Math.max(1, Math.round((packet.elapsedMs || 500) / 1000)),
        message: msg,
        reason: packet.abstain ? packet.abstainReason : '',
        artifact: isPlanning
          ? '.context/jira-corpus.json,.context/graph-tickets.json'
          : '.context/code-corpus.json,.context/graph-structural.json',
        ragScope: packet.scope,
        ragProviders: provStr,
        ragHits: packet.results.length,
        ragAbstain: packet.abstain,
        ragDuplicates: dupCount,
        skipEvalTrace: true,
        meta: {
          query: String(args.query || '').slice(0, 140),
          elapsedMs: packet.elapsedMs || 0,
          rrfK: RRF_K,
          weights: TIER_WEIGHTS,
          lexicalCoverage: packet.diagnostics?.lexicalCoverage ?? null,
          topCeScore: packet.diagnostics?.topCeScore ?? null,
          topVectorScore: packet.diagnostics?.topVectorScore ?? null,
          topBm25Score: packet.diagnostics?.topBm25Score ?? null,
          affectedSpecs: (packet.affectedSpecs || []).slice(0, 8),
          duplicateAlerts: (packet.duplicateAlerts || []).slice(0, 3).map(d => ({
            name: d.name || d.id,
            file: d.file || '',
            cosine: Number((d.cosine || d.score || 0).toFixed(3))
          })),
          topHits: topHitsMeta
        }
      });

      // Phase 16.2 — Emit line-by-line EvalOps JSONL decision trace for live RAG retrieval
      try {
        const { appendDecisionTrace } = require('../evalops/trace-logger');
        const lexCov = packet.abstainMetrics?.lexicalCoverage ?? 0;
        const grounded = !packet.abstain && packet.results.length > 0;
        appendDecisionTrace({
          ticket: args.ticket,
          agent: isPlanning ? 'plan-agent' : packet.scope === 'general' ? 'general-chat' : 'script-agent',
          stage: isPlanning ? 'DEFINE' : 'BUILD',
          decisionType: 'RAG_RETRIEVAL',
          action: `Hybrid RAG (${packet.scope}): "${String(args.query || '').slice(0, 100)}"`,
          expected: 'Grounded top-K hits (abstain=false, hits>=1)',
          actual: grounded
            ? `${packet.results.length} hits | lex=${Math.round(lexCov * 100)}% | top=${topHitsMeta[0]?.name || 'n/a'}`
            : `ABSTAIN (${packet.abstainReason || 'ungrounded'})`,
          correct: grounded,
          status: grounded ? 'PASS' : 'FAIL',
          errorType: grounded ? null : 'RAG_MISS',
          rework: false,
          score: grounded ? Math.max(0.5, lexCov) : 0,
          reason: grounded ? 'Grounded in scoped corpus evidence' : (packet.abstainReason || 'RAG missed expected context'),
          evidence: topHitsMeta.slice(0, 3).map(h => `${h.file}${h.startLine ? ':' + h.startLine : ''}`),
          meta: {
            scope: packet.scope,
            hits: packet.results.length,
            abstain: packet.abstain,
            lexicalCoverage: lexCov,
            duplicates: dupCount
          }
        });
      } catch {
        // EvalOps trace emission must never break RAG retrieval
      }
    } catch {
      // Telemetry emission must never break RAG retrieval
    }
  }

  if (args.json) {
    // Emit clean JSON without huge raw code bodies for downstream tooling/evals
    const slim = {
      ...packet,
      results: packet.results.map(r => ({
        id: r.chunk.id,
        corpus: r.chunk.corpus,
        kind: r.chunk.kind,
        name: r.chunk.name,
        file: r.chunk.file,
        startLine: r.chunk.startLine,
        endLine: r.chunk.endLine,
        ticketKey: r.chunk.ticketKey || null,
        module: r.chunk.module || null,
        finalScore: r.finalScore,
        rrfScore: r.rrfScore,
        bm25Score: r.bm25Score,
        vectorScore: r.vectorScore,
        rerankProb: r.rerankProb,
        ranks: r.ranks
      }))
    };
    console.log(JSON.stringify(slim, null, 2));
    return;
  }

  renderRagPacket(packet, args.explain);
}

if (require.main === module) {
  runCli().catch(err => {
    console.error('❌ RAG Query failed:', err.message);
    process.exit(1);
  });
}

module.exports = {
  SCOPE_PROFILES,
  TIER_WEIGHTS,
  DEFAULT_ABSTAIN_THRESHOLDS,
  DUPLICATE_COSINE_THRESHOLD,
  evaluateAbstainGate,
  runHybridRagQuery,
  evaluateAbstainGate,
  extractQueryAnchors
};
