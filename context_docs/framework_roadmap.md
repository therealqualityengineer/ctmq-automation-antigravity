# CTMQ Antigravity Automation Framework — Master Roadmap (v3.0)

> **Current Status — Phase 6 Complete (6.1 + 6.2 + 6.3 ✅):**
> Phases **0–6** are complete and operational: **Phase 5** (3-Corpus Chunking + Shared-Tokenizer BM25F + Local ONNX `Xenova/bge-small-en-v1.5` `int8` Vector Stores) and **Phase 6** (**Partitioned Knowledge Graph + `affected-specs.js` + 4-Tier RRF Hybrid RAG + Local ONNX Cross-Encoder Reranking `Xenova/ms-marco-MiniLM-L-6-v2` + Calibrated `ABSTAIN` Gate + Role-Scoped Wiring into `plan-agent`, `script-agent`, `qa-orchestrator-agent`**). Next up: **Phase 7 (Evals with Grounding Guard, `explorer-agent` & Fail-Closed Gates `ctx:gate`)**.

---

## 1. Current Maturity Snapshot (Phases 0–6 ✅ Complete)

| Layer | What Is Built Today | Live Metrics / Files |
| :--- | :--- | :--- |
| **Layer 1 — Playwright Automation** | Layered TypeScript POM, fixtures, test data, selective cleanup, custom telemetry reporter | `32` specs (`394` tests), `20` Page Objects (`471` methods), `39` fixtures, `20` utils, `28` test-data modules |
| **Layer 2 — Agents & Skills** | Autonomous [`qa-orchestrator-agent`](../.agents/agents/qa-orchestrator-agent.md) + [`manual-qa-agent`](../.agents/agents/manual-qa-agent.md) + 4 skills (`git-agent`, `plan-agent`, `script-agent`, `jira-agent`) + [`GEMINI.md`](../.agents/rules/GEMINI.md) | Role-scoped Hybrid RAG wired into `plan-agent` (`--scope planning`) & `script-agent` (`--scope automation`) + live Chrome manual QA + Atlassian MCP sync |
| **Layer 3 — Knowledge (v3.0 — Role-Scoped Hybrid RAG + Knowledge Graph)** | 3-Corpus Chunker + Secret Redaction (`redact.js`) + Shared-Tokenizer BM25F + Local ONNX `bge-small-en-v1.5` `int8` Vectors + Partitioned Knowledge Graph (`graph-structural.json`, `graph-tickets.json`) + `affected-specs.js` + 4-Tier RRF Hybrid RAG (`rag-query.js`) + Local ONNX `ms-marco-MiniLM-L-6-v2` Cross-Encoder Reranker + Calibrated `ABSTAIN` Gate (`queryTimeNetworkCall: false`) | `1,578` total chunks (`557` Jira/Test Plans + `23` Docs + `998` Code), `1,578` `int8` vectors (`591.8 KB` binary), Graph: `166n/357e` structural + `214n/655e` tickets, `0.77s` offline incremental sync |
| **Observability** | Real-time SSE **QA-SDLC Live Dashboard** (`http://127.0.0.1:5174`) | [`scripts/dashboard/server.js`](../scripts/dashboard/server.js), [`utils/telemetryReporter.ts`](../utils/telemetryReporter.ts) |

---

## 2. Target Architecture: 3-Corpus Hybrid RAG + Role-Scoped Agents

A core design rule of this framework ([`GEMINI.md`](../.agents/rules/GEMINI.md)) is **strict Separation of Concerns**:
- **`plan-agent`** focuses purely on **business logic, historical Jira tickets, and existing test scenarios** — it never touches or gets biased by automation code.
- **`script-agent`** focuses purely on **Playwright architecture, Page Objects, locators, fixtures, and UI gotchas**.
- **`qa-orchestrator-agent`** orchestrates **both** seamlessly, inheriting full RAG intelligence end-to-end without violating agent boundaries.

```mermaid
flowchart TD
    subgraph CORPORA["LAYER 3 — 3-CORPUS KNOWLEDGE ENGINE (BM25 + Local int8 Vectors + Knowledge Graph)"]
        C1["Corpus 1: JIRA TICKETS & TEST PLANS\n500 to 2,000+ Jira Stories, Bugs, ACs, Comments\n+ test-plans/CTMQ-*.md Scenarios\n(Incremental Sync + BM25 + int8 Vectors)"]
        C2["Corpus 2: CURATED DOMAIN & EVIDENCE DOCS\napplication_knowledge.md + app_gotchas.md\n+ explorer-agent Verified Reports\n(Evidence-Tiered: Active / Observed / Refuted)"]
        C3["Corpus 3: TYPESCRIPT CODE CORPUS\npages/ + tests/ + fixtures/ + test-data/ + utils/\n(TS AST Symbol Chunks + BM25 + int8 Vectors\n+ Knowledge Graph & affected-specs)"]
    end

    subgraph RAG["HYBRID RAG ROUTER (RRF Fusion + Cross-Encoder Rerank + Calibrated ABSTAIN Gate)"]
        RP["Plan-Scoped RAG Profile\n(--scope planning)\nQueries: Jira Tickets + Test Plans + Domain Docs\nBlocks: Raw Code Implementation"]
        RS["Script-Scoped RAG Profile\n(--scope automation)\nQueries: Code Corpus + Gotchas + Graph + affected-specs\nIncludes: Semantic Duplicate & Locator Check"]
    end

    C1 --> RP
    C2 --> RP
    C2 --> RS
    C3 --> RS
    C1 -. "Ticket-to-Spec Graph Links" .-> RS

    subgraph ORCH["LAYER 2 — AGENT ORCHESTRATION (qa-orchestrator-agent)"]
        OR["qa-orchestrator-agent\nTrigger: Implement Test {TicketNumber}"]
        GA1["1. git-agent\nBranch Safety"]
        PA["2. plan-agent\nAccurate, Non-Hallucinated\nTest Cases & Jira Sync"]
        EX["2.5 / 3.5 explorer-agent\nRead-Only Live Confirmation\n(Triggered on ABSTAIN / Unconfirmed UI)"]
        SA["3. script-agent\nDRY Playwright Specs,\nExecution & Heal Governor"]
        GA2["4. git-agent\nCommit, Push & Raise PR"]
        JA["5. jira-agent\nSub-task & Parent Closure"]

        OR --> GA1 --> PA --> SA --> GA2 --> JA
        PA -. "on ABSTAIN" .-> EX
        SA -. "on ABSTAIN / RCA" .-> EX
    end

    RP -->|"Grounded Ticket History,\nCross-Feature Rules & Dedup"| PA
    RS -->|"Reusable POMs, Line Ranges,\nGotchas & Impact Map"| SA
```

---

## 3. End-to-End Evolution Roadmap (Phases 0 → 10)

```mermaid
flowchart LR
    subgraph DONE["COMPLETED (Phases 0–4)"]
        P0["Phase 0\nPlaywright POM"] --> P1["Phase 1\n4 Agent Skills +\nJira MCP"]
        P1 --> P2["Phase 2\nBlueprint &\nGotchas"]
        P2 --> P3["Phase 3\nTS AST Chunker &\nKeyword Corpus"]
        P3 --> P4["Phase 4\nQA Orchestrator &\nLive Dashboard"]
    end

    HOLD["CURRENT PAUSE\nBuild CTMQ Features\n(Long-Term Orders, etc.)\nGrow Jira to 500–2,000+ Tickets"]

    subgraph NEXT["UPCOMING BUILD (Phases 5–10)"]
        P5["Phase 5\n3-Corpus Chunking\n(Jira + Docs + Code),\nBM25 & int8 Vectors"] --> P6["Phase 6\nRole-Scoped Hybrid RAG,\nCross-Encoder, ABSTAIN\n& Knowledge Graph"]
        P6 --> P7["Phase 7\nEvals + Guard Metric,\nexplorer-agent &\nctx:gate Validators"]
        P7 --> P8["Phase 8\nHeal Governor, Bandit,\nAuto Counter-Examples &\nAPI Seeding"]
        P8 --> P9["Phase 9\nPlaywright Sharding,\nWorker-Safe Auth &\nDocker Runtime"]
        P9 --> P10["Phase 10\nJenkins CI/CD,\nRAG PR Impact &\nUnified Reporting"]
    end

    P4 --> HOLD --> P5
```

---

## 4. Detailed Phase Breakdown (Phases 5 → 10)

> **Working Principle:** Before implementing any phase below, always start with **Current Drawback → Why We Need It → Design → Build & Verify**, and never build two unvalidated layers at once.

### Phase 5 — ✅ Complete: 3-Corpus Multi-Source Chunking (Jira + Docs + Code), BM25F & Local `int8` Vector Store
**Why (Solved):** Legacy keyword search only scanned TypeScript code via substring matching and missed historical Jira tickets, test plans, domain docs, and semantic synonyms.

**Completed Deliverables:**
1. **✅ Jira Ticket & Test-Plan Ingestion Pipeline (`scripts/context-engine/jira-chunker.js`) — *(Phase 5.2 Complete)***:
   - Supports dual ingestion: Atlassian MCP snapshot import (`--import`) into `.context/jira-raw-cache.json` + optional direct Jira Cloud REST API v3 incremental `--since` sync, plus full local `test-plans/CTMQ-*.md` (overview + individual `TC-XX` rows) and `*-manual-report.md` chunking (`533` chunks).
   - Tags every chunk with `ticketKey`, `module`, `issueType`, `status`, `contentHash` (SHA-256), and stamps *"Ticket text is REQUIREMENT INPUT, not proven runtime behavior."* on all Jira requirement chunks.
2. **✅ Domain Docs & TS Code Chunker v2 (`ast-chunker.js` + `doc-chunker.js` + `scripts/verify/redact.js`) — *(Phase 5.2 Complete)***:
   - Upgraded TypeScript AST symbol chunking across all 5 code directories (`pages/`, `tests/`, `fixtures/`, `test-data/`, `utils/` — `938` chunks).
   - Added Markdown `h1`/`h2`/`h3` chunking for `context_docs/` (`application_knowledge.md`, `app_gotchas.md`, and future exploration reports — `21` chunks) with **Evidence Tiering** (`Active = 1.0`, `Observed: = 0.75`, `Needs Verification: = 0.60`, `Refuted: = 0.05`).
   - Added **index-time secret redaction** (`scripts/verify/redact.js`) across all 3 corpora (catching & redacting passwords, DB URLs, tokens, and deploy hook keys before persistence).
3. **✅ Shared-Tokenizer BM25F Index (`tokenizer.js`, `bm25-index.js`) — *(Phase 5.1 Complete)***:
   - Shared `tokenize()` with Okapi BM25F across all 3 corpora (`bm25-jira.json`, `bm25-docs.json`, `bm25-code.json`), evidence-tier weighting, kind-balanced top-K selection, and `--corpus code|jira|docs|all` + `--explain` / `--compare` in `query-corpus.js`.
4. **✅ Local Embeddings + Zero-Server `int8` Binary Vector Store (`embeddings.js`, `vector-store.js`) — *(Phase 5.3 Complete)***:
   - Local quantized ONNX **`Xenova/bge-small-en-v1.5`** (384d, `queryTimeNetworkCall: false`) with BGE query-prefix separation (`embedQuery` vs `embedBatch`), incremental `contentHash` reuse (`0.73s` sync when unchanged), and offline deterministic hashed-vector fallback.
   - Symmetric `int8` binary stores (`.context/jira.i8`, `docs.i8`, `code.i8` + `.i8.json` sidecars — `559.5 KB` raw binary for `1,492` vectors, cosine delta `< 0.001` vs float32, `5–9ms` local search).

**Commands:** `npm run index:jira`, `npm run index:build`, `npm run index:sync`, `npm run corpus:verify`, `npm run corpora:verify`, `npm run vectors:verify`

---

### Phase 6 — ✅ Complete: Role-Scoped Hybrid RAG, Cross-Encoder Reranking, `ABSTAIN` Gate & Knowledge Graph
**Why (Solved):** Previously neither `plan-agent` nor `script-agent` fused BM25 + semantic vectors + graph links, had role-scoped isolation, flagged semantic duplicate scenarios, or had a safety brake when corpus evidence was absent.

**Completed Deliverables:**
1. **✅ Partitioned Knowledge Graph & Impact Analyzer (`graph-builder.js`, `affected-specs.js`, `verify-graph.js`) — *(Phase 6.1 Complete)***:
   - Partitioned into `.context/graph-structural.json` (`166` nodes, `357` edges — zero Jira bloat on hot-path code traversal) and `.context/graph-tickets.json` (`214` nodes, `655` edges — Ticket ↔ Subtask ↔ LinkedTicket ↔ TestPlan ↔ ManualReport ↔ Spec ↔ Module ↔ DomainDoc).
   - `npm run graph:affected` resolves changed Page Objects, fixtures, test data, utils, Jira tickets, modules, or `--git-diff` into directly and transitively impacted Playwright specs + related gotchas (`9/9` checks passed).
2. **✅ Local Cross-Encoder Reranker (`reranker.js`) + Role-Scoped Hybrid RAG Engine (`rag-query.js`, `verify-rag.js`) — *(Phase 6.2 Complete)***:
   - **4-Tier Reciprocal Rank Fusion (`k = 60`)**: fuses Anchor Exact Matches (`1.5`) + BM25F (`1.0`) + Local `int8` Vectors (`1.0`) + Knowledge Graph Expansion (`0.7`), modulated by Evidence Tiering.
   - **Second-Pass Cross-Encoder Reranking**: local quantized ONNX **`Xenova/ms-marco-MiniLM-L-6-v2`** (`queryTimeNetworkCall: false`) with deterministic offline fallback.
   - **Profile A — `plan-agent` (`--scope planning`)**: Queries Jira Tickets + Test Plans + Manual Reports + `application_knowledge.md` + `graph-tickets.json` only — mechanically blocks all raw code & gotchas (`leaked = 0`).
   - **Profile B — `script-agent` (`--scope automation`)**: Queries Code AST + `app_gotchas.md` + `graph-structural.json` + ticket-to-spec links, emits token-budgeted outlines with `[Lstart-end]` line ranges, flags semantic duplicates (`cosine >= 0.85`), and attaches affected specs.
   - **Calibrated `ABSTAIN` Gate**: Emits `## ABSTAIN - THIS PACKET IS NOT GROUNDED` on out-of-domain queries (`3/3` OOD abstained, `0` false abstains on in-domain CTMQ queries, `10/10` verification checks passed).
3. **✅ Full Agent & Pipeline Wiring — *(Phase 6.3 Complete)***:
   - Wired `--scope planning` into `plan-agent/SKILL.md`, `--scope automation` + `graph:affected` into `script-agent/SKILL.md`, both into `qa-orchestrator-agent.md` & `GEMINI.md`, and `npm run index:sync` (3 corpora + BM25F + `int8` vectors + partitioned graph in `0.77s` offline).
   - Hardened `embeddings.js` (local-cache-first offline loading) and `vector-store.js` (prevents silent fallback downgrade of real ONNX `.i8` stores).

**Commands:** `npm run rag:query -- --scope <planning|automation> "<query>"`, `npm run graph:build`, `npm run graph:affected -- <target>`, `npm run graph:verify`, `npm run rag:verify`, `npm run index:sync`

---

### Phase 7 — Evals with Grounding Guard, `explorer-agent` & Fail-Closed Gates (`ctx:gate`)
**Why (Drawback Today):** Without evals, RAG tuning is guesswork; without a read-only explorer, unconfirmed UI gets guessed; without CLI validators, prompt rules can slip.

**Deliverables:**
1. **Retrieval Evaluation Suite (`eval-retrieval.js`, `weight-sweep.js`, `abstention-sweep.js`)**:
   - Golden set covering **both** `--scope planning` (Jira/Doc queries) and `--scope automation` (Code/Locator queries) plus out-of-domain trap queries.
   - Measures `recall@8`, `nDCG@8`, abstention accuracy, and enforces the **Lexical Grounding Guard Metric** (rejecting tweaks that cause hallucination).
2. **Dedicated Read-Only `explorer-agent` Skill (`.agents/skills/explorer-agent/SKILL.md`)**:
   - Formalizes ad-hoc `scratch/probe-*.ts` scripts into safe read-only live app verification (`Verified` / `Needs Verification` / `Projected` labels), triggered whenever `plan-agent` or `script-agent` hits `ABSTAIN` or ambiguous DOM failures.
   - Exploration reports are automatically re-indexed into Corpus 2.
3. **Mechanical Fail-Closed Validators & `npm run ctx:gate`**:
   - `secret-scan.js --strict`, `verify-anchors.js`, `lint-arch.js` (generation quality gate checking `GEMINI.md` rules), and `context-health-check.js` (index SHA freshness + Jira/doc drift warnings).

---

### Phase 8 — Self-Heal Governor, Selector Bandit, Auto Counter-Examples & API Seeding
**Why (Drawback Today):** Healing loops need hard brakes, learning loops need negative counter-examples (not just wins), and UI-only setup slows down large regression suites.

**Deliverables:**
1. **Self-Heal Governor**: Enforces `maxHealsPerRun`, `maxHealMsPerRun`, `noProgressLimit`, and `quarantineThreshold: 3` while forbidding assertion weakening.
2. **Auto-Captured Experience Store & Selector Bandit**: Wired into [`utils/telemetryReporter.ts`](../utils/telemetryReporter.ts) to auto-record **both winning exemplars AND failure counter-examples** + per-page locator reliability rankings (`merge=union`, content-addressed IDs).
3. **Live Dashboard Intelligence Upgrade (`:5174`)**: Adds **Jira Corpus Coverage**, **RAG Eval Trends**, **Flake Leaderboard**, and **Selector Bandit Confidence** panels.
4. **AI Failure Triage (`scripts/triage/analyze-failures.js`)** + **Hybrid API Seeding (`api/`)** for fast entity setup/teardown (Orders, Temps, Clients, Users).

---

### Phase 9 — Execution Scaling: Playwright Sharding, Worker-Safe Auth & Docker Runtime
**Why (Drawback Today):** `workers: 2`, `headless: false`, and mutable `.auth_cookies.json` won't scale across 500–2,000+ tests in parallel CI containers.

**Deliverables:**
1. **Test Tagging Matrix**: `@smoke`, `@regression`, `@critical`, `@module:orders|admin|temp|client|users`.
2. **Worker-Safe Auth `setup` Project**: Immutable per-role `storageState` files in `.auth/` + `headless: !!process.env.CI`.
3. **Playwright Execution Sharding + Blob Merging + Duration Balancing**:
   - `--shard=X/N --reporter=blob` → `npx playwright merge-reports --reporter=html,junit,json` into one unified report.
   - Historical timing ledger (`.context/test-timings.json`) balances shards by duration.
   - *(Note on Index Sharding: Even at 2,000+ Jira tickets + 1,000 specs, our `int8` binary vectors stay <10 MB in RAM — index sharding is intentionally deferred unless multi-repo scale exceeds ~100k chunks.)*
4. **Dockerized Runtime**: `Dockerfile` (`mcr.microsoft.com/playwright:v1.49.0-noble`) + `docker-compose.yml` + clean env/secrets contract.

---

### Phase 10 — Jenkins CI/CD Pipeline, RAG PR Impact Gating & Unified Reporting
**Why (Final Milestone):** Automates quality verification on every PR and nightly schedule with fast feedback, parallel execution, and centralized reporting.

```mermaid
flowchart TD
    T["Jenkins Trigger\nPR / Merge to main / Nightly / Manual Params"] --> S1["Stage 1: Docker Agent, Checkout & Auth Setup"]
    S1 --> S2["Stage 2: Fail-Closed Gate (<30s)\nnpx tsc --noEmit + npm run ctx:gate"]
    S2 --> S3["Stage 3: Smart Test Selection\nPR: RAG Git-Diff affected-specs + @smoke\nNightly: Full @regression"]
    S3 --> S4["Stage 4: Parallel Sharded Execution\nShard 1/N .. N/N -> Blob Reports"]
    S4 --> S5["Stage 5: Unified Merge & AI Triage\nHTML + JUnit XML + Failure Classification"]
    S5 --> S6["Stage 6: Publish & Notify\nJUnit Trends + HTML Report + Traces + Slack/Jira"]
```

**Deliverables:**
- Declarative **`Jenkinsfile`** supporting parameterized builds (`TARGET_ENV`, `SUITE_MODE`, `SHARD_COUNT`, `BROWSER`, `TICKET_ID`), fast PR gating via RAG impact analysis, nightly parallel sharded regression, merged HTML + JUnit trend publishing, AI failure triage attachment, and safe reporter ordering (core reporters first, external Jira/Slack reporters last).

---

## 5. Readiness Checklist (When Resuming From App & Jira Expansion)

| Step | Milestone | Trigger Condition |
| :--- | :--- | :--- |
| **Now (In Progress)** | Build CTMQ features (Long-Term Orders, multi-module workflows) & grow Jira backlog (500–2,000+ tickets) | Continue using current `qa-orchestrator-agent` / `plan-agent` / `script-agent` |
| **Resume → Milestone 1** | **Phase 5**: 3-Corpus Chunker (Jira + Docs + Code) + BM25 + Local `int8` Vectors | Ready when Jira backlog & app modules are built out |
| **Milestone 2** | **Phase 6**: Role-Scoped Hybrid RAG (`plan-agent` vs. `script-agent`) + `ABSTAIN` + Knowledge Graph | Follows Milestone 1 |
| **Milestone 3** | **Phase 7**: Golden Eval Suite + Grounding Guard + `explorer-agent` + `npm run ctx:gate` | Follows Milestone 2 |
| **Milestone 4** | **Phase 8**: Heal Governor + Selector Bandit + Auto Counter-Examples + Live Dashboard + API Seeding | Follows Milestone 3 |
| **Milestone 5** | **Phase 9**: Tags + Worker-Safe Auth + Playwright Sharding + Blob Merge + Docker | Follows Milestone 4 |
| **Milestone 6** | **Phase 10**: Jenkins CI/CD (`Jenkinsfile`) + RAG PR Impact + Unified Reporting | Final production milestone |
