# CTMQ Antigravity Automation Framework — Master Roadmap (v4.0 — Complete)

> **Current Status — All Phases 0–10 ✅ 100% Complete:**
> Every milestone on the CTMQ Antigravity Roadmap (**Phases 0–10**) is built, verified, and operational — spanning Playwright POM & Hybrid API Seeding (`api/`), 7 specialized Agent Skills & Orchestrators, 3-Corpus Hybrid RAG + ONNX `int8` Vectors + Cross-Encoder Reranker + `ABSTAIN` Gate + Golden Eval Grounding Guard, Mechanical Fail-Closed Gates (`ctx:gate`), Self-Heal Governor + Experience Store + Selector Bandit, QA-SDLC Live Dashboard Intelligence UI (`:5174`), Worker-Safe Auth + LPT Sharding + Docker Runtime, and the full 6-stage **Phase 10 Jenkins CI/CD Pipeline** (Docker, `ctx:gate`, RAG PR Impact selection, parallel shards + blob merge, headless CI triage, and Slack/Jira notifications).

---

## 1. Current Maturity Snapshot

| Layer | What Is Built Today | Live Metrics / Files |
| :--- | :--- | :--- |
| **Layer 1 — Playwright Automation** | Domain-organized TypeScript POM (`tests/<module>/`), custom fixtures (`apiSeeder` + `cleanup`), typed REST API seeding (`api/`), test data, strictly read-only Neon DB guard (`utils/dbClient.ts`), Monocart + JUnit + telemetry/learning reporters, `@smoke`/`@regression`/`@CTMQ-*` tags | `40` specs (`433` tests), `22` Page Objects (`580` methods), `43` fixtures, `5` `api/` modules, `7` utils, `33` test-data modules |
| **Layer 2 — Agents & Skills** | Autonomous [`qa-orchestrator-agent`](../.agents/agents/qa-orchestrator-agent.md) + [`manual-qa-agent`](../.agents/agents/manual-qa-agent.md) + [`triage-agent`](../.agents/agents/triage-agent.md) + skills (`git-agent`, `plan-agent`, `explorer-agent`, `script-agent`, `jira-agent`, `manual-qa-agent`, `triage-agent`) + [`GEMINI.md`](../.agents/rules/GEMINI.md) | Role-scoped Hybrid RAG wired into `plan-agent` (`--scope planning`) & `script-agent` (`--scope automation`) + read-only `explorer-agent` on `ABSTAIN` + Self-Heal Governor (`maxHeals=3`, diff guard) + live Chrome manual QA + failure triage & Jira Bug reporting via Atlassian MCP |
| **Layer 3 — Knowledge, Learning & Quality Gates (v3.3)** | 3-Corpus Chunker + Secret Redaction (`redact.js`) + Shared-Tokenizer BM25F + Local ONNX `bge-small-en-v1.5` `int8` Vectors + Partitioned Knowledge Graph + 4-Tier RRF Hybrid RAG + Cross-Encoder Reranker + Calibrated `ABSTAIN` Gate + **24-Query Golden Eval Suite & Lexical Grounding Guard** + **Mechanical Fail-Closed Gate (`ctx:gate`)** + **Experience Store (Wins + Counter-Examples) & Selector Bandit (`merge=union`)** | `1,907` total chunks (`660` Jira + `34` Docs + `1,213` Code), `1,907` `int8` vectors, Graph: `203n/436e` structural + `249n/780e` tickets, Eval: `Recall@8=75.3%`, `nDCG@8=91.2%`, `MRR=89.8%`, `ABSTAIN F1=100%`, Bandit: `285` indexed selectors (`86` rock-solid), `ctx:gate`: `4/4` |
| **CI/CD & Observability** | Parameterized [`Jenkinsfile`](../Jenkinsfile) + headless CI triage (`scripts/triage/analyze-failures.js`) + real-time SSE **QA-SDLC Live Dashboard** (`http://127.0.0.1:5174`) with **Intelligence** tab (Jira Coverage, RAG Eval Trends, Flake Leaderboard, Selector Bandit) | [`Jenkinsfile`](../Jenkinsfile), [`utils/monocartReport.ts`](../utils/monocartReport.ts), [`scripts/dashboard/server.js`](../scripts/dashboard/server.js), [`utils/telemetryReporter.ts`](../utils/telemetryReporter.ts) |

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
    subgraph DONE["ALL PHASES COMPLETE (Phases 0–10 ✅)"]
        P0["Phase 0\nPlaywright POM"] --> P1["Phase 1\nAgent Skills +\nJira MCP"]
        P1 --> P2["Phase 2\nBlueprint &\nGotchas"]
        P2 --> P3["Phase 3\nTS AST Chunker &\nKeyword Corpus"]
        P3 --> P4["Phase 4\nQA Orchestrator &\nLive Dashboard"]
        P4 --> P5["Phase 5\n3-Corpus Chunking,\nBM25F & int8 Vectors"]
        P5 --> P6["Phase 6\nRole-Scoped Hybrid RAG,\nCross-Encoder, ABSTAIN\n& Knowledge Graph"]
        P6 --> P7["Phase 7\nEvals + Grounding Guard,\nexplorer-agent &\nctx:gate Validators"]
        P7 --> P8["Phase 8\nHeal Governor, Bandit,\nCounter-Examples, Intel UI\n& API Seeding"]
        P8 --> P9["Phase 9\nWorker-Safe Auth,\nLPT Sharding, Blob Merge\n& Docker Runtime"]
        P9 --> P10["Phase 10\nJenkins Docker + ctx:gate,\nRAG PR Impact, Parallel Shards\n& Notifications"]
    end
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

### Phase 8 — ✅ Complete (8.1 + 8.2 + 8.3 + 8.4): Self-Heal Governor, Selector Bandit, Auto Counter-Examples, Dashboard Intelligence & API Seeding
**Why (Solved):** Self-healing loops now have hard mechanical circuit-breakers & assertion-integrity guards; every test run captures both winning exemplars and failure counter-examples + Bayesian locator confidence; the live dashboard surfaces Jira coverage, RAG eval trends, flakes, and bandit rankings; and `api/` provides fast REST seeding paired with automatic `cleanup` LIFO teardown.

**Completed Deliverables:**
1. **✅ Self-Heal Governor & Headless CI Failure Triage (`scripts/triage/heal-governor.js`, `scripts/triage/analyze-failures.js`) — *(Phase 8.1 Complete)***:
   - Enforces `maxHealsPerRun: 3`, `maxHealMsPerRun: 300000`, `noProgressLimit: 2`, `quarantineThreshold: 3`, forbids healing `REAL_APP_BUG`, and mechanically blocks assertion downgrades/deletions, silent `.catch()`, `test.skip`/`fixme`/`only`, and hard sleeps `> 2000ms` via `npm run triage:check-diff`.
   - `npm run triage:analyze` ingests `reports/test-summary.json`, classifies failures into `AUTOMATION_ISSUE`, `FLAKY_TEST`, `REAL_APP_BUG`, or `ENV_INFRA`, correlates with `graph-structural.json`, `app_gotchas.md`, and Experience Store history, and outputs `reports/triage-report.json` + `reports/triage-report.md`.
2. **✅ Auto-Captured Experience Store & Selector Bandit (`scripts/triage/experience-store.js`, `utils/telemetryReporter.ts`, `.gitattributes`) — *(Phase 8.2 Complete)***:
   - Wired into [`utils/telemetryReporter.ts`](../utils/telemetryReporter.ts) to auto-record content-addressed winning exemplars (`kind: 'win'`) AND failure/flake counter-examples (`kind: 'counter_example'`) into `.context/experience-store.jsonl`, plus Beta-Binomial/UCB1 per-page locator reliability into `.context/selector-bandit.jsonl` (`merge=union` in `.gitattributes`, secret-redacted).
   - Wired `scripts/context-engine/eval-retrieval.js` to append eval history into `.context/rag-eval-history.jsonl`.
3. **✅ Live Dashboard Intelligence Upgrade (`:5174` — `scripts/dashboard/server.js`, `public/index.html`, `public/app.js`, `public/styles.css`) — *(Phase 8.3 Complete)***:
   - Added `/api/intelligence` + dedicated 4th **Intelligence** tab with **Jira Corpus Coverage**, **RAG Eval Trends & Grounding Guard**, **Flake Leaderboard & Self-Heal Governor**, and **Selector Bandit Confidence** panels.
4. **✅ Hybrid REST API Seeding (`api/` + `apiSeeder` Fixture) — *(Phase 8.4 Complete)***:
   - Added [`api/BaseApiClient.ts`](../api/BaseApiClient.ts), [`api/AdminLookupApi.ts`](../api/AdminLookupApi.ts), [`api/EntitiesApi.ts`](../api/EntitiesApi.ts), [`api/ApiSeeder.ts`](../api/ApiSeeder.ts), and `apiSeeder` fixture in [`fixtures/customFixtures.ts`](../fixtures/customFixtures.ts) (strictly REST API-only per Rule 0, auto-tracked in `TestCleanup`, indexed in Corpus 3 & checked by `lint-arch.js`).
   - Verified end-to-end by `scripts/verify/verify-phase8.js` (`7/7` positive + negative tamper proofs).

**Commands:** `npm run triage:analyze`, `npm run triage:governor`, `npm run triage:check-diff`, `npm run bandit:sync`, `npm run bandit:summary`, `npm run phase8:verify`

---

### Phase 9 — ✅ Complete (9.1 + 9.2 + 9.3 + 9.4): Execution Scaling — Worker-Safe Auth, LPT Sharding, Blob Merge & Docker Runtime
**Why (Solved):** Parallel CI workers and sharded containers now share immutable per-role `.auth/admin.json` state (zero cookie write races), execute duration-balanced Greedy LPT shards (`1.002x` balance ratio across 4 shards) merged via `merge.config.ts`, slice by `@critical` / `@module:<domain>`, and run reproducibly inside Docker.

**Completed Deliverables:**
1. **✅ Worker-Safe Auth `setup` Project (`utils/authStorage.ts`, `tests/setup/auth.setup.ts`, `playwright.config.ts`, `fixtures/customFixtures.ts`) — *(Phase 9.1 Complete)***:
   - Replaced legacy mutable `.auth_cookies.json` with atomic per-role `storageState` files under `.auth/` (`setup` project runs once before `chromium` workers; workers read immutable `.auth/admin.json` read-only while keeping unauthenticated specs isolated).
2. **✅ Playwright Sharding, Blob Merging & Duration-Balanced Shard Planner (`merge.config.ts`, `scripts/sharding/shard-planner.js`, `.context/test-timings.json`) — *(Phase 9.2 Complete)***:
   - Added `PW_BLOB_REPORT=true` mode in `playwright.config.ts` + unified `merge.config.ts` (`npm run report:merge` → Monocart HTML + JUnit + Agent Summary + Playwright HTML + JSON).
   - Built Greedy LPT bin-packing shard planner backed by EWMA-smoothed `.context/test-timings.json` (auto-updated by `utils/telemetryReporter.ts`), balancing `40` specs (`433` tests) across `4` shards at `1.002x` max/avg ratio.
   - *(Note on Index Sharding: Even at 2,000+ Jira tickets + 1,000 specs, our `int8` binary vectors stay <10 MB in RAM — index sharding remains intentionally deferred unless multi-repo scale exceeds ~100k chunks.)*
3. **✅ Extended Tagging Matrix (`scripts/sharding/tag-matrix.js`) — *(Phase 9.3 Complete)***:
   - Standardized `@module:<domain>` across `40/40` specs and `@critical` across `9` core release-blocking suites on top of `@smoke`, `@regression`, and `@CTMQ-*`.
4. **✅ Dockerized Playwright Runtime (`Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.env.example`) — *(Phase 9.4 Complete)***:
   - Built non-root `mcr.microsoft.com/playwright:v1.49.0-noble` runtime + 5-service Compose stack (`auth-setup`, `playwright`, `shard-1`, `shard-2` with read-only `.auth:ro`, and `report-merger`) with clean `.env` secrets contract.
   - Verified end-to-end by `scripts/verify/verify-phase9.js` (`5/5` checks passed).

**Commands:** `npm run auth:setup`, `npm run shard:sync`, `npm run shard:plan -- --shards 4`, `npm run shard:run -- --shard 1/4`, `npm run report:merge`, `npm run tags:audit`, `npm run phase9:verify`

---

### Phase 10 — ✅ Complete: Jenkins CI/CD Pipeline, RAG PR Impact Gating, Parallel Shards & Unified Notifications
**Why (Solved):** Every PR, merge, manual run, and nightly regression now runs through a 6-stage fail-closed CI pipeline with fast RAG PR Impact test selection, parallel duration-balanced LPT shards, unified Monocart/JUnit reporting, headless CI failure triage, and Slack/Jira notifications.

```mermaid
flowchart TD
    T["Jenkins Trigger\nPR / Merge to main / Nightly / Manual Params"] --> S1["Stage 1: Build Info, npm ci & Optional Docker Image"]
    S1 --> S2["Stage 2: Fail-Closed Quality Gate (<30s)\ntsc + npm run ctx:gate + npm run triage:check-diff"]
    S2 --> S3["Stage 3: Staging Wake-Up, auth:setup & Smart Selection\nselect-tests.js (PR Impact git-diff / Tag / Nightly)"]
    S3 --> S4["Stage 4: Parallel Sharded Execution\nShard 1/N .. N/N (run-shard.js) -> Blob Reports"]
    S4 --> S5["Stage 5: Unified Blob Merge & Headless CI Triage\nreport:merge + triage:analyze"]
    S5 --> S6["Stage 6: Safe Post-Order Publish & Notify\nJUnit -> Monocart HTML -> Archive -> notify.js (Slack/Jira)"]
```

**Completed Deliverables:**
1. **✅ Smart CI Test Selector (`scripts/ci/select-tests.js`)**: Resolves `PR Impact (RAG Git-Diff + @smoke)` via `affected-specs.js` + `@critical` guardrails, supports `By Tag`, `By Spec / Folder`, `By Test Name / Ticket (Grep)`, `Nightly Full Regression`, and `All Tests`, and writes duration-balanced `.ci-shard-plan.json`.
2. **✅ CI Shard Executor (`scripts/ci/run-shard.js`)**: Executes each shard natively or inside the Phase 9 Docker container (`USE_DOCKER=true` with read-only `.auth:ro` mount and `PW_BLOB_REPORT=true`).
3. **✅ Unified CI Notifier (`scripts/ci/notify.js`)**: Dispatches Slack Block Kit & Jira Cloud ADF summaries combining `reports/test-summary.json` + `reports/triage-report.json` with safe graceful no-op when unconfigured.
4. **✅ Upgraded 6-Stage [`Jenkinsfile`](../Jenkinsfile)**: Wires Docker toggle, Stage 2 fail-closed `ctx:gate` + `triage:check-diff`, worker-safe `auth:setup`, parallel LPT sharding, unified blob merge, headless CI failure triage, and safe post-action ordering (`junit` → `publishHTML` → `archiveArtifacts` → `notify.js`).
   - Verified end-to-end by `scripts/verify/verify-phase10.js` (`5/5` checks passed).

**Commands:** `npm run ci:select`, `npm run ci:run-shard`, `npm run ci:notify -- --dry-run`, `npm run phase10:verify`

---

## 5. Readiness Checklist & Roadmap Tracker

| Milestone | Scope | Status |
| :--- | :--- | :--- |
| **Milestone 1** | **Phase 5**: 3-Corpus Chunker (Jira + Docs + Code) + BM25F + Local `int8` Vectors | ✅ Complete |
| **Milestone 2** | **Phase 6**: Role-Scoped Hybrid RAG (`plan-agent` vs. `script-agent`) + Reranker + `ABSTAIN` + Knowledge Graph | ✅ Complete |
| **Milestone 3** | **Phase 7**: Golden Eval Suite + Grounding Guard + `explorer-agent` + `npm run ctx:gate` | ✅ Complete |
| **Milestone 4** | **Phase 8**: Heal Governor + Headless CI Triage + Selector Bandit + Auto Counter-Examples + Live Dashboard Intelligence + Hybrid API Seeding (`api/`) | ✅ Complete |
| **Milestone 5** | **Phase 9**: Worker-Safe Auth (`setup` + `.auth/`) + LPT Sharding + Blob Merge + Extended Tags + Docker Runtime | ✅ Complete |
| **Milestone 6** | **Phase 10**: Jenkins CI/CD (`Jenkinsfile`) upgrades — Docker, `ctx:gate`, RAG PR Impact, Parallel Shards, Headless Triage & Notifications | ✅ Complete |
