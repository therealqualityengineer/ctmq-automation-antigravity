# CTMQ Antigravity Automation Framework — Master Roadmap (v3.0)

> **Current Status — Phase 5 Complete (5.1 + 5.2 + 5.3 ✅):**
> Phases **0–5** are complete and operational: **Phase 5.1 (Shared-Tokenizer BM25F Ranked Search)**, **Phase 5.2 (3-Corpus Multi-Source Chunking: Jira + Test Plans + Domain/Gotcha Docs + Code AST v2 + Index-Time Secret Redaction)**, and **Phase 5.3 (Local ONNX `Xenova/bge-small-en-v1.5` Embeddings + Zero-Server `int8` Binary Vector Stores)**. Next up: **Phase 6 (Role-Scoped Hybrid RAG, Cross-Encoder Reranking, `ABSTAIN` Gate & Knowledge Graph)**.

---

## 1. Current Maturity Snapshot (Phases 0–5 ✅ Complete)

| Layer | What Is Built Today | Live Metrics / Files |
| :--- | :--- | :--- |
| **Layer 1 — Playwright Automation** | Layered TypeScript POM, fixtures, test data, selective cleanup, custom telemetry reporter | `31` specs (`388` tests), `19` Page Objects (`426` methods), `37` fixtures, `20` utils, `27` test-data modules |
| **Layer 2 — Agents & Skills** | Autonomous [`qa-orchestrator-agent`](../.agents/agents/qa-orchestrator-agent.md) + [`manual-qa-agent`](../.agents/agents/manual-qa-agent.md) + 4 skills (`git-agent`, `plan-agent`, `script-agent`, `jira-agent`) + [`GEMINI.md`](../.agents/rules/GEMINI.md) | Live Chrome manual QA + Atlassian MCP sync (`QA Testing Antigravity` sub-task + sibling audit + closure) |
| **Layer 3 — Knowledge (v2.0 — 3-Corpus BM25F + Local `int8` Vectors)** | 3-Corpus Chunker (Jira + Test Plans, Domain/Gotcha Docs with Evidence Tiering, TS Code AST v2) + Secret Redaction (`redact.js`) + Shared-Tokenizer BM25F + Local ONNX `bge-small-en-v1.5` `int8` Vector Stores (`queryTimeNetworkCall: false`) | `1,492` total chunks (`533` Jira/Test Plans + `21` Docs + `938` Code), `3` BM25F indexes (`bm25-jira.json`, `bm25-docs.json`, `bm25-code.json`), `3` `int8` binary stores (`jira.i8`, `docs.i8`, `code.i8` — `559.5 KB` binary total), `0.73s` incremental sync |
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

### Phase 6 — Role-Scoped Hybrid RAG, Cross-Encoder Reranking, `ABSTAIN` Gate & Knowledge Graph
**Why (Drawback Today):** Neither `plan-agent` nor `script-agent` has semantic cross-ticket awareness, duplicate-scenario scoring, or an *"I don't know"* safety brake.

**Deliverables:**
1. **Hybrid Multi-Tier RAG Engine (`rag-query.js`) with Role-Scoped Profiles**:
   - Fuses **BM25** + **Anchor Exact Matches** + **Vector Cosine** + **Graph Tier** via **Reciprocal Rank Fusion (`k = 60`)**.
   - Adds second-pass **Cross-Encoder Reranking** (`Xenova/ms-marco-MiniLM-L-6-v2`) for high-precision top-K context packets.
   - **Profile A — `plan-agent` (`--scope planning`)**:
     - Queries **Jira Ticket Corpus + Existing Test Plans + `application_knowledge.md`** only (strictly excludes `pages/` & `tests/` code).
     - Surfaces related prior tickets, cross-module dependencies (e.g., how *Long-Term Orders* interact with *Shifts*, *Order Types*, *Temp Certifications*, *Clients*), historical bugs/edge cases, and already-written scenarios to avoid duplicate test cases.
   - **Profile B — `script-agent` (`--scope automation`)**:
     - Queries **TS Code Corpus + `app_gotchas.md` + Knowledge Graph + `affected-specs.js`**.
     - Returns token-budgeted outlines with exact `[Lstart-end]` line ranges (enforcing *No Full-File Reads*) and flags duplicate specs (`similarity >= 0.85`).
   - **Automatic Inheritance by `qa-orchestrator-agent`**:
     - Phase 2 invokes `plan-agent` (`--scope planning`) → Phase 3 invokes `script-agent` (`--scope automation`) — end-to-end grounded execution with zero role bleeding.
2. **Calibrated `ABSTAIN` Gate**:
   - If corpus term coverage falls below the calibrated threshold, emits `## ABSTAIN - THIS PACKET IS NOT GROUNDED` so agents never invent requirements or selectors.
3. **Partitioned Knowledge Graph & `affected-specs.js`**:
   - Typed graph (`Ticket ↔ TestPlan ↔ Spec ↔ Fixture ↔ PageObject ↔ Locator/Route ↔ Gotcha`) partitioned into `graph-structural.json` + `graph-tickets.json` so scaling to 2,000+ tickets never slows down hot-path queries.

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
