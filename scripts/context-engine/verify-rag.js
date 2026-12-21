/**
 * Phase 6.2 Verification Suite — Role-Scoped Hybrid RAG, Cross-Encoder & ABSTAIN Gate
 *
 * Verifies:
 *   1. Strict Separation of Concerns: `--scope planning` returns ZERO code corpus chunks
 *      (`pages/`, `tests/`, `fixtures/`, `test-data/`, `utils/`) and ZERO `gotcha` chunks.
 *   2. Automation Scope Completeness: `--scope automation` surfaces Page Objects, fixtures,
 *      existing specs, gotchas, and graph-linked affected specs with exact line ranges.
 *   3. Multi-Tier RRF + Ticket Anchor + Graph Expansion (`CTMQ-86` in both scopes).
 *   4. Cross-Encoder Reranking + `queryTimeNetworkCall: false` invariant.
 *   5. Semantic Paraphrase Recall (when exact identifiers aren't in the query).
 *   6. Calibrated `ABSTAIN` Gate: 0 false abstains on real CTMQ queries, 100% abstention on
 *      out-of-domain trap queries (Kubernetes, Bitcoin, Shopify).
 *   7. Semantic Duplicate Detection (`cosine >= 0.85`).
 */

const { runHybridRagQuery } = require('./rag-query');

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

async function run() {
  console.log('\n🧪 Phase 6.2 Verification: Role-Scoped Hybrid RAG, Cross-Encoder & ABSTAIN Gate');
  console.log('='.repeat(80));

  // 1. Planning Scope Isolation & Grounding
  const planOrders = await runHybridRagQuery({
    scope: 'planning',
    query: 'Orders new order modal active client validation shift auto fill',
    limit: 12
  });

  const leakedCodeInPlan = planOrders.results.filter(
    r =>
      r.chunk.corpus === 'code' ||
      r.chunk.kind === 'gotcha' ||
      /^(pages|tests|fixtures|test-data|utils)\//.test(r.chunk.file || '')
  );
  check(
    'Planning scope strictly blocks ALL code corpus & gotcha chunks (Separation of Concerns)',
    leakedCodeInPlan.length === 0 && planOrders.results.length >= 4,
    `returned=${planOrders.results.length}, leaked=${leakedCodeInPlan.length}`
  );

  check(
    'Planning scope query for Orders modal is GROUNDED with Jira + Domain Docs + Test Plans',
    !planOrders.abstain &&
      planOrders.results.some(r => r.chunk.corpus === 'jira') &&
      planOrders.results.some(r => r.chunk.kind === 'domain_doc'),
    `abstain=${planOrders.abstain}, providers=${planOrders.providers.vector}+${planOrders.providers.reranker}`
  );

  check(
    'Query-time network call invariant strictly enforced (queryTimeNetworkCall === false)',
    planOrders.providers.queryTimeNetworkCall === false
  );

  // 2. Automation Scope Completeness + Graph Impact
  const autoOrders = await runHybridRagQuery({
    scope: 'automation',
    ticket: 'CTMQ-86',
    query: 'Orders New Order modal searchable listbox active client temp',
    limit: 12
  });

  const hasOrdersPage = autoOrders.results.some(
    r => r.chunk.kind === 'class' && r.chunk.name === 'OrdersPage'
  );
  const hasOrdersSpec = autoOrders.results.some(
    r => r.chunk.kind === 'test' && r.chunk.file === 'tests/orders/ordersNewModal.spec.ts'
  );
  const hasOrdersGotcha = autoOrders.results.some(
    r => r.chunk.kind === 'gotcha' && /orders/i.test(r.chunk.name || '')
  );
  check(
    'Automation scope surfaces OrdersPage, ordersNewModal.spec.ts & Orders gotcha',
    !autoOrders.abstain && hasOrdersPage && hasOrdersSpec && hasOrdersGotcha,
    `OrdersPage=${hasOrdersPage}, spec=${hasOrdersSpec}, gotcha=${hasOrdersGotcha}`
  );

  check(
    'Automation scope attaches graph-linked impacted specs (affected-specs)',
    Boolean(autoOrders.impactedSpecs?.allSpecs?.includes('tests/orders/ordersNewModal.spec.ts')),
    `impacted=[${(autoOrders.impactedSpecs?.allSpecs || []).join(', ')}]`
  );

  // 3. Multi-tier fusion & ticket anchor precision
  const anchorPlan = await runHybridRagQuery({
    scope: 'planning',
    query: 'CTMQ-86',
    limit: 8
  });
  check(
    'Ticket anchor query "CTMQ-86" pulls CTMQ-86 test_plan & manual_report in planning scope',
    !anchorPlan.abstain &&
      anchorPlan.grounding.hasAnchorMatch &&
      anchorPlan.results.some(r => r.chunk.ticketKey === 'CTMQ-86'),
    `topHit=${anchorPlan.results[0]?.chunk?.id}`
  );

  // 4. Semantic paraphrase query (no exact identifier names)
  const paraphrase = await runHybridRagQuery({
    scope: 'automation',
    query: 'popup form for booking a staffing shift with required customer dropdown',
    limit: 10
  });
  const foundOrdersViaParaphrase = paraphrase.results.some(
    r =>
      /order|shift/i.test(r.chunk.name || '') ||
      /orders|shifts/i.test(r.chunk.file || '')
  );
  check(
    'Semantic paraphrase query recalls Orders/Shifts automation assets',
    !paraphrase.abstain && foundOrdersViaParaphrase,
    `abstain=${paraphrase.abstain}, top=${paraphrase.results[0]?.chunk?.name}`
  );

  // 5. Additional in-domain queries MUST stay GROUNDED (0 false abstains)
  const inDomainQueries = [
    { scope: 'planning', query: 'Temp mandatory fields duplicate email phone validation' },
    { scope: 'automation', query: 'Certifications and Specialties CRUD modal add edit delete' },
    { scope: 'automation', query: 'Status options dropdown active inactive filter' }
  ];
  let falseAbstains = 0;
  for (const q of inDomainQueries) {
    const out = await runHybridRagQuery({ ...q, limit: 8 });
    if (out.abstain) {
      falseAbstains++;
      console.error(`    ↳ False abstain on [${q.scope}] "${q.query}": ${out.abstainReason}`);
    }
  }
  check(
    'Zero false abstains across in-domain CTMQ queries',
    falseAbstains === 0,
    `${inDomainQueries.length - falseAbstains}/${inDomainQueries.length} grounded`
  );

  // 6. Out-of-domain trap queries MUST trigger ABSTAIN
  const oodQueries = [
    { scope: 'planning', query: 'Kubernetes helm chart horizontal pod autoscaler ingress' },
    { scope: 'automation', query: 'Bitcoin wallet elliptic curve private key signature' },
    { scope: 'planning', query: 'Shopify checkout Apple Pay shipping tax calculator' }
  ];
  let abstainedCount = 0;
  for (const q of oodQueries) {
    const out = await runHybridRagQuery({ ...q, limit: 8 });
    if (out.abstain) {
      abstainedCount++;
    } else {
      console.error(
        `    ↳ Failed to abstain on OOD [${q.scope}] "${q.query}" ` +
        `(cov=${out.grounding.lexicalCoverage}, vec=${out.grounding.topVectorSim}, ce=${out.grounding.topRerankProb})`
      );
    }
  }
  check(
    'Calibrated ABSTAIN gate blocks ALL out-of-domain trap queries',
    abstainedCount === oodQueries.length,
    `${abstainedCount}/${oodQueries.length} abstained`
  );

  // 7. Semantic Duplicate Detection (exact existing test scenario description)
  const dupProbe = await runHybridRagQuery({
    scope: 'automation',
    query: 'TC-01/TC-08/TC-09 - Verify modal shell, top/bottom toolbars, mandatory asterisks, exclusions, validation recovery & Reset Form',
    limit: 8
  });
  check(
    'Duplicate detector flags existing test scenario when similarity >= 0.85',
    dupProbe.duplicateAlerts.length >= 1,
    `alerts=${dupProbe.duplicateAlerts.length}` +
      (dupProbe.duplicateAlerts[0] ? ` (top cos=${dupProbe.duplicateAlerts[0].cosine})` : '')
  );

  // 8. General-Scope Unified Hybrid RAG (Jira + Docs + Code + Both Graphs) + OOD ABSTAIN
  const generalOrders = await runHybridRagQuery({
    scope: 'general',
    query: 'How does Orders active client filtering work and which Jira ticket added it?',
    limit: 12
  });
  const generalCorpora = new Set(generalOrders.results.map(r => r.chunk.corpus));
  check(
    'General scope returns unified 3-corpus grounded results (Jira + Docs + Code)',
    !generalOrders.abstain &&
      generalCorpora.has('jira') &&
      generalCorpora.has('docs') &&
      generalCorpora.has('code'),
    `corpora=[${Array.from(generalCorpora).join(', ')}], hits=${generalOrders.results.length}`
  );

  const generalOod = await runHybridRagQuery({
    scope: 'general',
    query: 'Kubernetes helm chart horizontal pod autoscaler ingress',
    limit: 8
  });
  check(
    'General scope still enforces calibrated ABSTAIN on out-of-domain queries',
    generalOod.abstain === true,
    `abstain=${generalOod.abstain}`
  );

  console.log('='.repeat(80));
  console.log(`📊 Phase 6.2 Hybrid RAG Verification: ${passed}/${passed + failed} checks passed.\n`);
  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('❌ Verification crashed:', err);
  process.exit(1);
});
