# CTMQ Antigravity Automation Framework — Master Roadmap (v3.2)

> **Current Status — Phases 0–7 ✅ Complete (7.1 + 7.2 + 7.3 ✅) | Selected Phase 8–10 Capabilities Pulled Forward:**
> Phases **0–7** are complete and operational — including **Phase 7** (**24-Query Golden Retrieval Eval Suite + Lexical Grounding Guard + RRF Weight & ABSTAIN Sweeps + Strictly Read-Only `explorer-agent` + Mechanical Fail-Closed Gate `npm run ctx:gate`**), alongside early-delivered Phase 8–10 capabilities (**`triage-agent`**, **Monocart Reporter + `test-summary.json/.md`**, **`@smoke`/`@regression`/`@CTMQ` tag matrix**, **CI-ready `playwright.config.ts`**, **parameterized `Jenkinsfile`**, and **strictly read-only DB guardrails**). Next up: **Phase 8 remaining deliverables (Self-Heal Governor, Selector Bandit, Counter-Examples, Dashboard Analytics & API Seeding)** or **Phase 9 (Worker-Safe Auth, Playwright Sharding & Docker)**.

---

## 1. Current Maturity Snapshot

| Layer | What Is Built Today | Live Metrics / Files |
| :--- | :--- | :--- |
| **Layer 1 — Playwright Automation** | Domain-organized TypeScript POM (`tests/<module>/`), custom fixtures, test data, selective API-only cleanup, strictly read-only Neon DB guard (`utils/dbClient.ts`), Monocart + JUnit + telemetry reporters, `@smoke`/`@regression`/`@CTMQ-*` tags | `40` specs (`433` tests), `22` Page Objects (`552` methods), `42` fixtures, `7` utils, `33` test-data modules |
| **Layer 2 — Agents & Skills** | Autonomous [`qa-orchestrator-agent`](../.agents/agents/qa-orchestrator-agent.md) + [`manual-qa-agent`](../.agents/agents/manual-qa-agent.md) + [`triage-agent`](../.agents/agents/triage-agent.md) + skills (`git-agent`, `plan-agent`, `explorer-agent`, `script-agent`, `jira-agent`, `manual-qa-agent`, `triage-agent`) + [`GEMINI.md`](../.agents/rules/GEMINI.md) | Role-scoped Hybrid RAG wired into `plan-agent` (`--scope planning`) & `script-agent` (`--scope automation`) + read-only `explorer-agent` on `ABSTAIN` + live Chrome manual QA + failure triage & Jira Bug reporting via Atlassian MCP |
| **Layer 3 — Knowledge & Quality Gates (v3.2 — Hybrid RAG + Evals + Fail-Closed Gates)** | 3-Corpus Chunker + Secret Redaction (`redact.js`) + Shared-Tokenizer BM25F + Local ONNX `bge-small-en-v1.5` `int8` Vectors + Partitioned Knowledge Graph (`graph-structural.json`, `graph-tickets.json`) + `affected-specs.js` + 4-Tier RRF Hybrid RAG (`rag-query.js`) + Local ONNX `ms-marco-MiniLM-L-6-v2` Cross-Encoder Reranker + Calibrated `ABSTAIN` Gate + **24-Query Golden Eval Suite & Lexical Grounding Guard** + **Mechanical Fail-Closed Gate (`ctx:gate`)** | `1,858` total chunks (`660` Jira/Test Plans + `34` Docs + `1,164` Code), `1,858` `int8` vectors (`696.8 KB` binary), Graph: `198n/436e` structural + `249n/780e` tickets, Eval: `Recall@8=75.3%`, `nDCG@8=91.2%`, `MRR=89.8%`, `ABSTAIN F1=100%`, `ctx:gate`: `4/4` in `~235ms` |
| **CI/CD & Observability** | Parameterized [`Jenkinsfile`](../Jenkinsfile) (tag/spec/grep/all modes, Render wake-up, JUnit + Monocart HTML + `test-summary.md` archiving) + real-time SSE **QA-SDLC Live Dashboard** (`http://127.0.0.1:5174`) | [`Jenkinsfile`](../Jenkinsfile), [`utils/monocartReport.ts`](../utils/monocartReport.ts), [`scripts/dashboard/server.js`](../scripts/dashboard/server.js), [`utils/telemetryReporter.ts`](../utils/telemetryReporter.ts) |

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
    subgraph DONE["COMPLETED (Phases 0–7)"]
        P0["Phase 0\nPlaywright POM"] --> P1["Phase 1\nAgent Skills +\nJira MCP"]
        P1 --> P2["Phase 2\nBlueprint &\nGotchas"]
        P2 --> P3["Phase 3\nTS AST Chunker &\nKeyword Corpus"]
        P3 --> P4["Phase 4\nQA Orchestrator &\nLive Dashboard"]
        P4 --> P5["Phase 5\n3-Corpus Chunking,\nBM25F & int8 Vectors"]
        P5 --> P6["Phase 6\nRole-Scoped Hybrid RAG,\nCross-Encoder, ABSTAIN\n& Knowledge Graph"]
        P6 --> P7["Phase 7\nEvals + Grounding Guard,\nexplorer-agent &\nctx:gate Validators"]
    end

    subgraph NEXT["REMAINING BUILD (Phases 8–10)"]
        P8["Phase 8 (Partial ✅)\nHeal Governor, Bandit,\nCounter-Examples &\nAPI Seeding"] --> P9["Phase 9 (Partial ✅)\nPlaywright Sharding,\nWorker-Safe Auth &\nDocker Runtime"]
        P9 --> P10["Phase 10 (Partial ✅)\nJenkins RAG PR Impact,\nParallel Shards &\nUnified Notifications"]
    end

    P7 --> P8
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

### Phase 7 — ✅ Complete (7.1 + 7.2 + 7.3): Evals with Grounding Guard, `explorer-agent` & Fail-Closed Gates (`ctx:gate`)
**Why (Solved):** RAG tuning is now quantitatively benchmarked with a Lexical Grounding Guard instead of guesswork; unconfirmed UI/API facts route to a strictly read-only `explorer-agent`; and `GEMINI.md` safety/architecture/freshness rules are mechanically enforced fail-closed via CLI.

**Completed Deliverables:**
1. **✅ Retrieval Evaluation Suite (`eval/golden-set.json`, `eval-retrieval.js`, `weight-sweep.js`, `abstention-sweep.js`) — *(Phase 7.1 Complete)***:
   - 24-query golden benchmark covering `--scope planning` (8), `--scope automation` (10), and out-of-domain `ABSTAIN` trap queries (6) with graded relevance (`primary=2`, `secondary=1`).
   - Measures `Recall@8` (`75.3%`), `nDCG@8` (`91.2%`), `MRR` (`89.8%`), `ABSTAIN F1` (`100.0%`, `0` false abstains, `0` OOD leaks), and enforces the **Lexical Grounding Guard Metric** (`93.8%`, `0` planning→code leaks, `queryTimeNetworkCall === false`).
   - Eval diagnostics drove 4 concrete RAG improvements: per-file Pass 1 diversity (`max 2/file`), `chunk.file` in cross-encoder passages, camelCase/filename anchor matching, and per-file anchor diversification (`max 3/file`).
2. **✅ Dedicated Read-Only `explorer-agent` Skill (`.agents/skills/explorer-agent/SKILL.md` + `context_docs/explorations/README.md`) — *(Phase 7.2 Complete)***:
   - Formalizes strictly read-only live staging inspection (zero UI/API/DB mutation) with Evidence Tier labels (`Verified:` `1.0`, `Observed:` `0.75`, `Needs Verification:` / `Projected:` `0.60`, `Refuted:` `0.05`).
   - Reports under `context_docs/explorations/*.md` (excluding `README.md`) auto-index into Corpus 2 (`kind: 'exploration'`) and surface in both `--scope planning` and `--scope automation`; wired into `GEMINI.md`, `plan-agent`, `script-agent`, `qa-orchestrator-agent`, and `rag-query.js` `ABSTAIN` banner.
3. **✅ Mechanical Fail-Closed Validators & `npm run ctx:gate` — *(Phase 7.3 Complete)***:
   - `scripts/verify/secret-scan.js --strict` (scrubbed 5 legacy hardcoded password literals from `test-data/` and docs; zero leaks across 220 files).
   - `scripts/verify/verify-anchors.js` (verifies `1,921` corpus/graph file+line anchors + `15` doc links).
   - `scripts/verify/lint-arch.js` (mechanically enforces Rule 0 strictly read-only DB, domain test folders, `customFixtures`, `POM` inheritance, no `test.only`, staging-only target, hard-sleep guard).
   - `scripts/verify/context-health-check.js` (verifies all 14 `.context/` artifacts, ONNX `int8` vector alignment, and source-vs-index freshness).
   - `scripts/verify/ctx-gate.js` (`4/4` fail-closed in `~235ms`) + `scripts/verify/verify-phase7.js` (`7/7` positive + negative tamper proofs).

**Commands:** `npm run rag:eval`, `npm run rag:sweep:weights`, `npm run rag:sweep:abstain`, `npm run ctx:gate`, `npm run ctx:gate -- --with-eval`, `npm run phase7:verify`

---

### Phase 8 — 🟨 Partial (~20% Complete): Self-Heal Governor, Selector Bandit, Auto Counter-Examples & API Seeding
**Why (Drawback Today):** Healing loops need hard brakes, learning loops need negative counter-examples (not just wins), and UI-only setup slows down large regression suites.

**Completed Ahead of Schedule:**
- ✅ Interactive AI Failure Triage & Self-Healing via [`triage-agent`](../.agents/agents/triage-agent.md) + Monocart Reporter failure summary (`reports/test-summary.json` / `reports/test-summary.md`).

**Remaining Deliverables:**
1. **Self-Heal Governor**: Enforces `maxHealsPerRun`, `maxHealMsPerRun`, `noProgressLimit`, and `quarantineThreshold: 3` while forbidding assertion weakening.
2. **Auto-Captured Experience Store & Selector Bandit**: Wired into [`utils/telemetryReporter.ts`](../utils/telemetryReporter.ts) to auto-record **both winning exemplars AND failure counter-examples** + per-page locator reliability rankings (`merge=union`, content-addressed IDs).
3. **Live Dashboard Intelligence Upgrade (`:5174`)**: Adds **Jira Corpus Coverage**, **RAG Eval Trends**, **Flake Leaderboard**, and **Selector Bandit Confidence** panels.
4. **Headless CI Failure Triage Script (`scripts/triage/analyze-failures.js`)** + **Hybrid API Seeding (`api/`)** for fast entity setup/teardown (Orders, Temps, Clients, Users).

---

### Phase 9 — 🟨 Partial (~25% Complete): Execution Scaling — Playwright Sharding, Worker-Safe Auth & Docker Runtime
**Why (Drawback Today):** Single-node `workers: 2` and mutable `.auth_cookies.json` won't scale across 500–2,000+ tests in parallel CI containers.

**Completed Ahead of Schedule:**
- ✅ Standardized `@smoke`, `@regression`, and `@CTMQ-*` tagging across all `40` specs + CI-driven `headless: !!process.env.CI`, `WORKERS`, and `RETRIES` in [`playwright.config.ts`](../playwright.config.ts).

**Remaining Deliverables:**
1. **Extended Tagging Matrix (Optional)**: Add `@critical` and `@module:orders|admin|temp|client|users` tags on top of existing tags.
2. **Worker-Safe Auth `setup` Project**: Replace mutable `.auth_cookies.json` with immutable per-role `storageState` files in `.auth/`.
3. **Playwright Execution Sharding + Blob Merging + Duration Balancing**:
   - `--shard=X/N --reporter=blob` → `npx playwright merge-reports --reporter=html,junit,json` into one unified report.
   - Historical timing ledger (`.context/test-timings.json`) balances shards by duration.
   - *(Note on Index Sharding: Even at 2,000+ Jira tickets + 1,000 specs, our `int8` binary vectors stay <10 MB in RAM — index sharding is intentionally deferred unless multi-repo scale exceeds ~100k chunks.)*
4. **Dockerized Runtime**: `Dockerfile` (`mcr.microsoft.com/playwright:v1.49.0-noble`) + `docker-compose.yml` + clean env/secrets contract.

---

### Phase 10 — 🟨 Partial (~40% Complete): Jenkins CI/CD Pipeline, RAG PR Impact Gating & Unified Reporting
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

**Completed Ahead of Schedule:**
- ✅ Parameterized [`Jenkinsfile`](../Jenkinsfile) (`ENVIRONMENT`, `RUN_MODE`, `TAG`, `SPEC_PATH`, `TEST_FILTER`, `WORKERS`, `RETRIES`, `HEADLESS`) with Render staging wake-up, JUnit XML publishing, Monocart HTML report publishing, and archived `reports/test-summary.md`.

**Remaining Deliverables:**
- Upgrade [`Jenkinsfile`](../Jenkinsfile) with Docker agent execution, fail-closed `npx tsc --noEmit && npm run ctx:gate` stage, RAG git-diff PR impact test selection (`npm run graph:affected -- --git-diff`), parallel sharded stages + blob merge, automated CI failure triage attachment, and Slack/Jira notifications (with safe reporter ordering).

---

## 5. Readiness Checklist & Roadmap Tracker

| Milestone | Scope | Status |
| :--- | :--- | :--- |
| **Milestone 1** | **Phase 5**: 3-Corpus Chunker (Jira + Docs + Code) + BM25F + Local `int8` Vectors | ✅ Complete |
| **Milestone 2** | **Phase 6**: Role-Scoped Hybrid RAG (`plan-agent` vs. `script-agent`) + Reranker + `ABSTAIN` + Knowledge Graph | ✅ Complete |
| **Milestone 3** | **Phase 7**: Golden Eval Suite + Grounding Guard + `explorer-agent` + `npm run ctx:gate` | ✅ Complete |
| **Milestone 4** | **Phase 8**: Heal Governor + Selector Bandit + Auto Counter-Examples + Live Dashboard + API Seeding | 🟨 Partial (`triage-agent` + Monocart done) |
| **Milestone 5** | **Phase 9**: Worker-Safe Auth + Playwright Sharding + Blob Merge + Docker | 🟨 Partial (tags + CI config done) |
| **Milestone 6** | **Phase 10**: Jenkins CI/CD (`Jenkinsfile`) upgrades — Docker, `ctx:gate`, RAG PR Impact, Parallel Shards & Notifications | 🟨 Partial (base parameterized `Jenkinsfile` done) |
