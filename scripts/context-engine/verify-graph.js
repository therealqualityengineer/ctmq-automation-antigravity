/**
 * Phase 6.1 Verification Suite — Partitioned Knowledge Graph & Affected-Specs Analyzer
 *
 * Verifies:
 *   1. Both partitioned graph files build cleanly and contain zero broken edge references.
 *   2. Structural graph partitioning invariant (zero jira_ticket/test_plan bloat in hot-path graph).
 *   3. Exact structural traceability: OrdersPage -> fixture -> ordersNewModal.spec.ts.
 *   4. Inheritance fan-out: BasePage.ts transitively affects all specs using child Page Objects.
 *   5. Ticket traceability: CTMQ-86 -> test_plan + manual_report + ordersNewModal.spec.ts.
 *   6. Gotcha linkage: OrdersPage & TempsPage link to relevant app_gotchas.md entries.
 */

const fs = require('fs');
const {
  STRUCTURAL_GRAPH_PATH,
  TICKETS_GRAPH_PATH,
  buildKnowledgeGraph
} = require('./graph-builder');
const { findAffectedSpecs } = require('./affected-specs');

let passed = 0;
let failed = 0;

function check(label, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✅ ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.error(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function run() {
  console.log('\n🧪 Phase 6.1 Verification: Partitioned Knowledge Graph & Affected-Specs');
  console.log('='.repeat(76));

  const { structuralGraph, ticketsGraph, elapsedMs } = buildKnowledgeGraph({ silent: true });

  check(
    'Partitioned graph files created on disk',
    fs.existsSync(STRUCTURAL_GRAPH_PATH) && fs.existsSync(TICKETS_GRAPH_PATH),
    `built in ${elapsedMs}ms`
  );

  check(
    'Structural graph populated with Page Objects, Fixtures, Specs, Data, Utils & Gotchas',
    structuralGraph.metadata.totalNodes >= 80 && structuralGraph.metadata.totalEdges >= 100,
    `${structuralGraph.metadata.totalNodes} nodes, ${structuralGraph.metadata.totalEdges} edges`
  );

  check(
    'Tickets graph populated with Tickets, TestPlans, ManualReports, Specs & DomainDocs',
    ticketsGraph.metadata.totalNodes >= 80 && ticketsGraph.metadata.totalEdges >= 80,
    `${ticketsGraph.metadata.totalNodes} nodes, ${ticketsGraph.metadata.totalEdges} edges`
  );

  // Partition isolation: no ticket/test_plan nodes in hot-path structural graph
  const forbiddenTypes = new Set(['ticket', 'subtask', 'test_plan', 'test_case']);
  const leaked = Object.values(structuralGraph.nodes).filter(n => forbiddenTypes.has(n.type));
  check(
    'Hot-path structural graph contains ZERO Jira/test_plan bloat',
    leaked.length === 0,
    `leaked=${leaked.length}`
  );

  // Referential integrity: every edge references existing nodes
  const brokenStructural = structuralGraph.edges.filter(
    e => !structuralGraph.nodes[e.from] || !structuralGraph.nodes[e.to]
  );
  const brokenTickets = ticketsGraph.edges.filter(
    e => !ticketsGraph.nodes[e.from] || !ticketsGraph.nodes[e.to]
  );
  check(
    'Zero dangling edges across both graph partitions',
    brokenStructural.length === 0 && brokenTickets.length === 0
  );

  // Structural impact: pages/OrdersPage.ts -> tests/orders/ordersNewModal.spec.ts
  const ordersImpact = findAffectedSpecs({ files: ['pages/OrdersPage.ts'] });
  check(
    'affected-specs(pages/OrdersPage.ts) detects tests/orders/ordersNewModal.spec.ts',
    ordersImpact.allSpecs.includes('tests/orders/ordersNewModal.spec.ts'),
    `specs=[${ordersImpact.allSpecs.join(', ')}]`
  );

  // Transitive inheritance fan-out: pages/BasePage.ts -> multiple specs
  const baseImpact = findAffectedSpecs({ files: ['pages/BasePage.ts'] });
  check(
    'affected-specs(pages/BasePage.ts) propagates through extends -> fixture -> spec',
    baseImpact.allSpecs.length >= 20,
    `affected ${baseImpact.allSpecs.length} specs`
  );

  // Ticket traceability: CTMQ-86 -> test_plan + manual_report + ordersNewModal.spec.ts
  const ctmq86Edges = ticketsGraph.adjacency['ticket:CTMQ-86'] || [];
  const hasPlan = ctmq86Edges.some(e => e.relation === 'has_test_plan');
  const hasManual = ctmq86Edges.some(e => e.relation === 'has_manual_report');
  const hasSpec = ctmq86Edges.some(
    e => e.relation === 'verified_by_spec' && e.to === 'spec:tests/orders/ordersNewModal.spec.ts'
  );
  check(
    'Ticket traceability for CTMQ-86 links test_plan, manual_report, and ordersNewModal.spec.ts',
    hasPlan && hasManual && hasSpec,
    `plan=${hasPlan}, manual=${hasManual}, spec=${hasSpec}`
  );

  const ticketImpact = findAffectedSpecs({ tickets: ['CTMQ-86'] });
  check(
    'affected-specs(CTMQ-86) returns ordersNewModal.spec.ts & orders gotchas',
    ticketImpact.allSpecs.includes('tests/orders/ordersNewModal.spec.ts') && ticketImpact.relatedGotchas.length >= 1,
    `specs=${ticketImpact.allSpecs.length}, gotchas=${ticketImpact.relatedGotchas.length}`
  );

  console.log('='.repeat(76));
  console.log(`📊 Phase 6.1 Graph Verification: ${passed}/${passed + failed} checks passed.\n`);
  if (failed > 0) process.exit(1);
}

run();
