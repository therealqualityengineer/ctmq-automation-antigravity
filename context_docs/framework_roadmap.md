# CTMQ Antigravity Automation Framework — Master Roadmap (v5.0 — Generation 2)

> **Current Status — Generation 1 (Phases 0–10) ✅ 100% Complete | Generation 2 (Phases 11–16) ⬜ Planned:**
> - **Generation 1 (Phases 0–10 — Complete):** Every foundational milestone is built, verified, and operational — spanning Playwright POM & Hybrid API Seeding (`api/`), 7 specialized Agent Skills & Orchestrators, 3-Corpus Hybrid RAG + ONNX `int8` Vectors + Cross-Encoder Reranker + `ABSTAIN` Gate + Golden Eval Grounding Guard, Mechanical Fail-Closed Gates (`ctx:gate`), Self-Heal Governor + Experience Store + Selector Bandit, QA-SDLC Live Dashboard Intelligence UI (`:5174`), Worker-Safe Auth + LPT Sharding + Docker Runtime, and the 6-stage Jenkins CI/CD Pipeline.
> - **Generation 2 (Phases 11–16 — Next Frontier):** Two synergistic tracks built **directly inside this QA framework** so every concept delivers real automation value *and* hands-on mastery:
>   1. **Track A — Deep RAG & Beyond-Advanced AI QA (Phases 11 & 16):** Pushing past single-pass hybrid retrieval into Multi-Hop/Corrective RAG (CRAG), HyDE, Multimodal UI/Trace RAG, GraphRAG/RAPTOR summaries, Temporal Drift Detection, Failure-Fingerprint RCA, Custom MCP Server authoring, and EvalOps.
>   2. **Track B — IT Industry "Blind Spots" Practical Lab (Phases 12–15):** Demystifying modern IT architecture terms QA engineers hear every day but rarely build from the inside — **Hugging Face**, **Local SLMs**, **LangChain/LangGraph**, **Vector DBs**, **API Microservices**, **Webhooks**, **Message Queues (Redis/BullMQ)**, **GraphQL & Contract Testing**, **GitHub Actions CI/CD**, **Build & Deployment Strategies (Blue-Green/Canary/Feature Flags)**, **IaC (Terraform)**, **Observability (OpenTelemetry/Prometheus/Grafana)**, **Load/Chaos Engineering (k6)**, and **AppSec/Auth Internals**.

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

## 3. End-to-End Evolution Roadmap (Phases 0 → 16)

```mermaid
flowchart LR
    subgraph GEN1["GENERATION 1: COMPLETE (Phases 0–10 ✅)"]
        P0["Phase 0–4\nPOM, Agents,\nAST Corpus &\nLive Dashboard"] --> P5["Phase 5–6\n3-Corpus Hybrid RAG,\nint8 Vectors, Reranker\n& Knowledge Graph"]
        P5 --> P7["Phase 7–8\nEvals, explorer-agent,\nctx:gate, Heal Governor,\nBandit & API Seeding"]
        P7 --> P9["Phase 9–10\nWorker Auth, LPT Shards,\nDocker & 6-Stage\nJenkins CI/CD"]
    end

    subgraph GEN2["GENERATION 2: NEXT FRONTIER (Phases 11–16 ⬜)"]
        P11["Phase 11 (Track A)\nDeep RAG: CRAG, HyDE,\nMultimodal Traces,\nGraphRAG & Drift"] --> P12["Phase 12 (Track B: AI)\nHugging Face, Local SLMs,\nLangChain/LangGraph &\nVector DB (Qdrant)"]
        P12 --> P13["Phase 13 (Track B: Backend)\nQA Microservices, Webhooks,\nRedis/BullMQ Queues,\nGateway & Contracts"]
        P13 --> P14["Phase 14 (Track B: DevOps)\nGitHub Actions CI/CD,\nBlue-Green/Canary Deploy,\nFeature Flags & Terraform"]
        P14 --> P15["Phase 15 (Track B: SRE/Sec)\nOpenTelemetry/Grafana,\nk6 Load + Chaos &\nAppSec/JWT Gates"]
        P15 --> P16["Phase 16 (Track A+B)\nCustom CTMQ MCP Server\n& Full AI EvalOps"]
    end

    P9 --> P11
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

## 5. Generation 2 Roadmap (Phases 11 → 16): Deep RAG & IT Industry Blind Spots Lab

> **Core Philosophy — Build Inside the QA Platform, Zero Throwaway Toys:**
> 1. **Go Beyond Standard RAG (Track A):** Generation 1 proved single-pass hybrid search works. Generation 2 pushes into **self-correcting, multimodal, graph-summarized, failure-fingerprint, and drift-detecting RAG** that elevates QA automation far beyond standard test scripting.
> 2. **Eliminate IT Industry "Blind Spots" Practically (Track B):** QA engineers constantly test *around* terms like **SLMs, Hugging Face, LangChain, Webhooks, API Microservices, Message Queues, CI/CD Deployments, Canary Rollouts, IaC, and OpenTelemetry** without ever seeing what lives inside them. Every sub-phase below builds a **small, real, working component inside this QA framework** (never modifying the target app) so you learn the internals hands-on *while* making this QA platform genuinely more powerful.
> 3. **Same Execution Discipline:** Every sub-phase follows **Concept Inside (Demystify) → Current Drawback → Practical QA Design → Build & Verify (automated proof script)** — one validated layer at a time.

---

### Phase 11 — ⬜ Pending *(Track A — Deep RAG)*: Cognitive & Beyond-Advanced RAG for QA Automation
**Why We Need It:** Our Phase 5–7 RAG is **single-shot, text-only, and flat** (one query → RRF → cross-encoder → packet). Real QA problems span multiple modules, evolve over sprints, involve screenshots/DOM/API errors, and require verifying whether tests have drifted from Jira requirements.

1. **⬜ 11.1 — Agentic Multi-Hop, HyDE & Corrective RAG (CRAG) (`scripts/context-engine/crag-query.js`)** *(Balance: Practical Core Upgrade)*
   - **What It Is Inside:**
     - **Query Decomposition (Multi-Hop):** Splits a complex multi-module query (e.g., *"Temp certification mapping blocks delete on assigned Order"*) into targeted sub-queries, retrieves in parallel, and merges evidence.
     - **HyDE (Hypothetical Document Embeddings):** Generates a hypothetical Playwright spec snippet or bug pattern first, embeds *that*, and searches Corpus 3 — bridging the vocabulary gap between business prose and TypeScript code.
     - **Corrective RAG (CRAG):** Grades each retrieved chunk (`Relevant` / `Ambiguous` / `Irrelevant`); instead of an all-or-nothing `ABSTAIN`, automatically rewrites the query or routes *only the missing fact* to `explorer-agent`.
   - **QA Value:** Higher `Recall@8` on cross-module tickets and smarter self-healing retrieval without manual prompt tweaking.

2. **⬜ 11.2 — Failure-Fingerprint RAG & Auto-RCA Memory (`scripts/triage/fingerprint-rag.js`)** *(Balance: Quick High-Impact Win)*
   - **What It Is Inside:** Embeds structured failure signatures (error message + normalized stack trace + failing DOM snippet + HTTP status/payload) into a dedicated **Corpus 4 (`failures` + `experience-store.jsonl`)**.
   - **QA Value:** When CI fails, RAG immediately matches against past failures, resolved PR fixes, and historical Jira bugs (*"89% match to CTMQ-42 modal race — prior fix: wait for POST /api/orders response"*).

3. **⬜ 11.3 — Multimodal UI, DOM & API-Contract RAG (Corpus 4 & 5: Screenshots + ARIA Snapshots + OpenAPI/HAR)** *(Balance: Deep Engineering Sprint)*
   - **What It Is Inside:** Extends RAG beyond text to index **Monocart failure screenshots** (via local vision/CLIP embeddings or VLM captioning), **Playwright ARIA/DOM snapshots**, and **captured staging OpenAPI/HAR network schemas**.
   - **QA Value:** `script-agent` stops guessing API response schemas or hidden field constraints; visual/layout drift becomes searchable alongside code and Jira ACs.

4. **⬜ 11.4 — GraphRAG Community Summaries (RAPTOR), Temporal Decay & Requirement-to-Code Drift Detector** *(Balance: Deep Architectural Upgrade)*
   - **What It Is Inside:**
     - **GraphRAG / RAPTOR Hierarchical Summaries:** Clusters `graph-structural.json` + `graph-tickets.json` into domain workflow communities (e.g., *"Order Lifecycle"*, *"Admin Dependency Guards"*) and pre-synthesizes multi-level summaries.
     - **Temporal / Recency-Aware Scoring:** Gives newer Jira tickets/explorations precedence when requirements change across sprints so outdated ACs never override current behavior.
     - **AC-to-Test Drift Detector (`npm run rag:drift`):** Semantically compares Corpus 1 Jira ACs against Corpus 3 Playwright assertions to surface **Untested ACs**, **Orphan Specs**, and **Spec Drift** live in the `:5174` Dashboard!
   - **QA Value:** Turns RAG from a "search helper" into an **autonomous QA coverage auditor & risk-based regression predictor**.

---

### Phase 12 — ⬜ Pending *(Track B — AI Engineering Blind Spots)*: Hugging Face, Local SLMs, LangChain/LangGraph & Vector DBs
**Why We Need It:** Modern QA engineers test AI features and talk to AI/ML teams daily — understanding Hugging Face pipelines, local quantized SLMs, LangChain/LangGraph orchestration, and real Vector DB internals turns buzzwords into engineering muscle.

1. **⬜ 12.1 — Hugging Face Deep Dive Workbench (`scripts/ai-lab/hf-workbench.js`)** *(Balance: Quick Practical Win)*
   - **Blind Spot Demystified:** Hugging Face Hub, model cards, **Tokenizers** (BPE/WordPiece token splitting & context truncation traps), **Pipelines** (zero-shot classification, NER, summarization), ONNX vs PyTorch weights, and **Quantization** (FP32 vs INT8 vs Q4 latency/accuracy tradeoffs).
   - **Why QA Needs It:** Knowing why token limits silently truncate prompts, how quantization alters model accuracy, and how to benchmark model upgrades before shipping.
   - **Practical Build in This Repo:** Local HF workbench that: (a) inspects exact token counts of our RAG packets, (b) runs **zero-shot classification** to auto-tag Jira tickets & CI failures (`UI / API / Auth / Flake / App Bug`), (c) runs **NER-based PII/secret detection** to upgrade `redact.js` beyond regex, and (d) benchmarks FP32 vs INT8 vs Q4 locally.

2. **⬜ 12.2 — Local Small Language Models (SLMs) Sidecar (`scripts/ai-lab/slm-triage.js`)** *(Balance: Balanced Practical Lab)*
   - **Blind Spot Demystified:** What an **SLM** (1B–7B params like Qwen2.5-3B, Phi-3.5-mini, Llama-3.2-3B) actually is, **GGUF** files, **Ollama / llama.cpp** local inference server, OpenAI-compatible `/v1/chat/completions`, temperature/top-p, KV cache, latency, and **JSON-Schema Structured Outputs** — running 100% locally at \$0 cost.
   - **Why QA Needs It:** Testing local/edge AI features, validating structured JSON guarantees, catching hallucinations, and measuring latency vs accuracy against frontier LLMs.
   - **Practical Build in This Repo:** Local SLM sidecar wired into `triage:analyze` & `rag:query` that reads Playwright failure traces + RAG evidence and emits **strict-schema JSON** root-cause hypotheses, human-readable PR summaries, and Jira Bug drafts completely offline.

3. **⬜ 12.3 — LangChain & LangGraph Stateful QA Agent (`services/langchain-qa/`)** *(Balance: Balanced Practical Lab)*
   - **Blind Spot Demystified:** Why teams use **LangChain** (PromptTemplates, Retrievers, OutputParsers, Tool Calling, Callbacks/Tracing) and **LangGraph** (stateful cyclic graphs, nodes, conditional edges, checkpoints, human-in-the-loop interrupts) instead of ad-hoc prompt scripts.
   - **Why QA Needs It:** Debugging multi-step AI agent loops, infinite retries, tool-call argument mismatches, and prompt regressions in enterprise AI products.
   - **Practical Build in This Repo:** Build a real **LangGraph CRAG + Failure Triage Workflow** (`Retrieve → Grade Chunks → Rewrite Query if Low Score → Call SLM Classifier → Validate JSON Output → Emit Triage Report`) with full step-by-step trace visualization on our `:5174` Dashboard.

4. **⬜ 12.4 — Production Vector Database vs Flat Store (`docker-compose.yml` + `scripts/ai-lab/qdrant-sync.js`)** *(Balance: Quick Practical Win)*
   - **Blind Spot Demystified:** **HNSW** approximate nearest-neighbor graphs, collections, payloads, **pre-filtering vs post-filtering** (metadata filters like `module=orders AND evidenceTier=Active`), upsert/delete lifecycles, and hybrid dense+sparse queries inside a real DB engine.
   - **Why QA Needs It:** Testing search relevance, stale-index bugs, filter leakage across tenants/roles, and recall degradation at scale.
   - **Practical Build in This Repo:** Add **Qdrant** (via Docker Compose profile) alongside our local `.i8` binary store, mirror all 3 corpora with rich metadata filters, and build a side-by-side benchmark comparing our custom `int8` store vs Qdrant latency, memory, and `Recall@8`.

---

### Phase 13 — ⬜ Pending *(Track B — Backend & Distributed Systems Blind Spots)*: API Microservices, Webhooks, Queues & Contracts
**Why We Need It:** Almost every enterprise app QA tests is built from microservices, webhooks, API gateways, Redis caches, and async message queues. Building a miniature 3-service QA backend inside this repo makes distributed-systems debugging second nature.

1. **⬜ 13.1 — QA API Microservices & API Gateway (`services/rag-service/`, `services/triage-service/`, `services/qa-gateway/`)** *(Balance: Balanced Practical Lab)*
   - **Blind Spot Demystified:** Monolith vs **Microservices**, REST resource design, **OpenAPI/Swagger** (`/docs`), **Health & Readiness probes** (`/healthz`, `/readyz`), service-to-service HTTP calls, **Timeouts, Retries & Circuit Breakers**, **API Gateway** patterns (**JWT/API-Key Auth**, **Rate Limiting**, **Redis Response Caching**, and **`X-Request-Id` correlation**).
   - **Why QA Needs It:** Understanding HTTP 429/502/503/504 cascades, stale cache bugs, auth token boundaries, and distributed log tracing.
   - **Practical Build in This Repo:** Wrap our QA engine into 3 tiny, Dockerized Node microservices:
     - `rag-service` (`/v1/retrieve`, `/v1/affected-specs`, Swagger `/docs`)
     - `triage-service` (`/v1/triage/analyze`, `/v1/bandit`, calling `rag-service` with retry + circuit breaker)
     - `qa-gateway` (single entry point adding JWT auth, rate limiting, Redis caching, and `X-Request-Id`) — plus Playwright API test specs exercising rate limits, cache hits/misses, and circuit-breaker fallbacks!

2. **⬜ 13.2 — Event Webhooks Hub — Inbound & Outbound (`services/webhook-hub/`)** *(Balance: Quick High-Impact Win)*
   - **Blind Spot Demystified:** Polling vs Push **Webhooks**, **HMAC-SHA256 payload signing** (`X-Hub-Signature-256`), **Replay-Attack Protection** (timestamp tolerance), **Idempotency Keys** (handling duplicate webhook deliveries safely), **Exponential Backoff Retries**, and **Dead Letter Queues (DLQ)**.
   - **Why QA Needs It:** Webhooks are notorious for silent failures, duplicate event bugs (double-charges/double-runs), signature mismatches, and timeout retries.
   - **Practical Build in This Repo:** Build a real QA Webhook Hub that:
     - **Inbound:** Receives simulated/real GitHub PR, Jira Transition, and Render Deploy-Complete webhooks → verifies HMAC signature → deduplicates via idempotency key → automatically triggers `ci:select` PR impact analysis or targeted `@smoke` runs!
     - **Outbound:** Emits signed QA events (`run.started`, `run.failed`, `bug.detected`, `gate.blocked`) with automatic exponential backoff retries and a inspectable DLQ panel in the `:5174` Dashboard.

3. **⬜ 13.3 — Message Queues & Async Workers (`Redis` + `BullMQ` in `services/qa-worker/`)** *(Balance: Balanced Practical Lab)*
   - **Blind Spot Demystified:** Synchronous HTTP vs **Async Message Queues**, Producers, Consumers, Worker Pools, Concurrency limits, **Ack/Nack**, **Backpressure**, Job Progress Events, and Dead Letter Queues.
   - **Why QA Needs It:** Testing eventual consistency, stuck jobs, race conditions across parallel consumers, and duplicate message processing.
   - **Practical Build in This Repo:** Decouple heavy QA jobs (`rag:reindex`, `slm:triage`, `playwright:shard`) through **Redis + BullMQ**: `webhook-hub` or `qa-gateway` enqueues jobs instantly (`202 Accepted`) → `qa-worker` processes them asynchronously → streams real-time job progress to the `:5174` Live Dashboard!

4. **⬜ 13.4 — API Protocols & Consumer-Driven Contract Testing (`GraphQL` + `OpenAPI Validation` + `Pact-style Contracts`)** *(Balance: Quick Practical Win)*
   - **Blind Spot Demystified:** REST vs **GraphQL** (queries, schemas, N+1 problem) vs **SSE/WebSockets**, and how **Consumer-Driven Contract Testing** catches microservice breaking changes in seconds without flaky E2E environments.
   - **Why QA Needs It:** Writing targeted contract tests so backend teams cannot silently break API schemas relied on by frontends or downstream services.
   - **Practical Build in This Repo:** Add a lightweight **GraphQL Intelligence API** (`/graphql` querying specs, flakes, selector bandit, and Jira coverage in a single query) + automated **Contract Tests** between `triage-service` (consumer) and `rag-service` (provider) wired into CI.

---

### Phase 14 — ⬜ Pending *(Track B — DevOps, CI/CD, Build & Deployment Blind Spots)*: Real Pipelines, Rollouts, Feature Flags & IaC
**Why We Need It:** "Build & Deploy", "Canary", "Blue-Green", "Rollback", "Feature Flags", and "Terraform" are daily release conversations. Actually building, packaging, deploying, canary-splitting, and auto-rolling back our own QA services turns DevOps from a black box into a clear pipeline.

1. **⬜ 14.1 — Modern CI/CD Deep Dive: GitHub Actions + Artifact Promotion (`.github/workflows/`)** *(Balance: Quick High-Impact Win)*
   - **Blind Spot Demystified:** CI Runners, Event Triggers (`pull_request`, `workflow_dispatch`, `repository_dispatch` webhook trigger), **Dependency Caching**, **Matrix Builds**, **Build Artifacts vs Container Images**, **SemVer Tagging**, **Branch Protection Rules**, and **Secrets/OIDC**.
   - **Why QA Needs It:** Diagnosing why CI differs from local, optimizing slow pipelines, gating PR merges cleanly, and wiring automated PR test comments.
   - **Practical Build in This Repo:** Complement our Phase 10 `Jenkinsfile` with full **GitHub Actions workflows**:
     - `pr-quality-gate.yml`: Fast PR gate (`tsc`, `ctx:gate`, `triage:check-diff`, RAG PR-impact test selection, automated PR comment summary).
     - `build-and-publish.yml`: Multi-stage Docker build → image tagging (`semver` + commit SHA) → optional push to GitHub Container Registry (`ghcr.io`) + SBOM generation.

2. **⬜ 14.2 — Build, Packaging & Deployment Strategies: Blue-Green, Canary & Auto-Rollback (`deploy/`)** *(Balance: Balanced Practical Lab)*
   - **Blind Spot Demystified:** The complete **Build → Package → Registry → Deploy → Health Check → Smoke Gate → Promote / Rollback** lifecycle; **Multi-Stage Dockerfiles** (tiny production images vs bloated dev images); **Blue-Green** (instant traffic cutover) vs **Canary** (`90% v1 / 10% v2` progressive traffic split) deployments.
   - **Why QA Needs It:** Designing post-deploy smoke gates, understanding why only 10% of users see a bug during a canary rollout, and automating instant rollbacks when QA checks fail.
   - **Practical Build in This Repo:** Package our QA Dashboard + `qa-gateway` with a **multi-stage production Dockerfile**, run a local **NGINX Reverse Proxy Blue-Green / Canary simulator** (`docker-compose.deploy.yml`) with live traffic shifting (`100% Blue → 90/10 Canary → 100% Green`), and wire a **Playwright Post-Deploy Smoke Gate** that automatically triggers a **rollback to Blue** if a Canary health/smoke check fails! *(Optional extension: deploy the Dashboard/Webhook Hub to a free cloud host like Render/Fly.io.)*

3. **⬜ 14.3 — Feature Flags & Progressive Delivery (`utils/featureFlags.js` + Dashboard Toggle UI)** *(Balance: Quick Practical Win)*
   - **Blind Spot Demystified:** Separating **Deployment** (code pushed to prod) from **Release** (feature turned on for users) via **Feature Flags**, percentage rollouts, environment overrides, and instant **Kill Switches**.
   - **Why QA Needs It:** Testing the Flag-ON vs Flag-OFF matrix, catching leaky flag defaults, and verifying kill-switch fallback behavior.
   - **Practical Build in This Repo:** Add a live Feature Flag registry controlling our own framework features (`enable_crag_loop`, `enable_slm_triage`, `use_qdrant_vectors`, `enable_chaos_faults`) toggleable live via API & the `:5174` Dashboard, with Playwright tests verifying both ON and OFF states.

4. **⬜ 14.4 — Infrastructure as Code (IaC) Basics with Terraform (`infra/terraform/`)** *(Balance: Balanced Practical Lab)*
   - **Blind Spot Demystified:** Declarative vs imperative setup, **State Files (`terraform.tfstate`)**, **`init → plan → apply → drift → destroy`**, variables/outputs, and environment parity (`dev` / `staging` / `prod`).
   - **Why QA Needs It:** Understanding environment drift bugs (*"works in staging, fails in prod"*), ephemeral preview environments per PR, and reproducible test infrastructure.
   - **Practical Build in This Repo:** Manage our local Docker QA stack (networks, Redis, Qdrant, `rag-service`, `qa-gateway`, Dashboard containers) declaratively via **Terraform Docker Provider** (`infra/terraform/`) — zero cloud spend, 100% real Terraform workflow (`plan`, `apply`, intentional drift detection, `destroy`).

---

### Phase 15 — ⬜ Pending *(Track B — Observability, SRE, Performance & Security Blind Spots)*: Production Engineering Mastery
**Why We Need It:** When production slows down, drops requests, or fails a security review, teams open Grafana, OpenTelemetry traces, k6 load profiles, and OWASP/JWT audits. Building these directly onto our QA microservices demystifies SRE and AppSec from day one.

1. **⬜ 15.1 — Observability Trinity: OpenTelemetry + Prometheus + Grafana (`observability/`)** *(Balance: Balanced Practical Lab)*
   - **Blind Spot Demystified:** The 3 Pillars of Observability — **Structured JSON Logs** (correlated by `traceId`), **Metrics** (RED: Rate, Errors, Duration; `p50`/`p95`/`p99` histograms), and **Distributed Traces** (OpenTelemetry spans hopping from Playwright → `qa-gateway` → `triage-service` → `rag-service` → Redis).
   - **Why QA Needs It:** Proving *which* downstream microservice caused a 12-second UI timeout instead of filing a vague "page is slow" bug.
   - **Practical Build in This Repo:** Instrument our QA microservices + Playwright telemetry with **OpenTelemetry**, scrape `/metrics` with **Prometheus**, and ship a pre-built Docker **Grafana** dashboard visualizing RAG latency `p95`, test flake rate, queue depth, and error budgets!

2. **⬜ 15.2 — Performance, Load & Chaos Testing (`tests/perf/` with `k6` + Chaos Fault Proxy)** *(Balance: Quick Practical Win)*
   - **Blind Spot Demystified:** **Load vs Stress vs Spike vs Soak testing**, Virtual Users (VUs), Requests/sec (RPS), **Tail Latency (`p95`/`p99`)**, saturation curves, and **Chaos Engineering** (deliberately injecting latency, HTTP 500s, and dependency outages).
   - **Why QA Needs It:** Catching performance regressions and resilience gaps before production traffic exposes them.
   - **Practical Build in This Repo:** Write **k6** load scripts benchmarking `qa-gateway` & `rag-service` under concurrency + add a Chaos middleware flag (`inject_latency_ms`, `inject_500_rate`) to prove our retries, circuit breakers, and Playwright tests handle partial failures gracefully.

3. **⬜ 15.3 — AppSec, Auth Internals & AI Security Gates (`scripts/verify/security-gate.js`)** *(Balance: Quick High-Impact Win)*
   - **Blind Spot Demystified:** **JWT internals** (`Header.Payload.Signature`, expiry, algorithm confusion), **OAuth2 flows** (Authorization Code + PKCE vs Client Credentials), **CORS / CSP / CSRF / Rate-Limit headers**, **Supply-Chain Security** (`npm audit`, SBOM), and **AI Prompt Injection / Data Exfiltration** testing.
   - **Why QA Needs It:** Shifting security left — catching auth bypasses, missing security headers, vulnerable packages, and LLM prompt injections automatically in CI.
   - **Practical Build in This Repo:** Add automated negative security tests against `qa-gateway` (expired/tampered JWT, missing HMAC, rate-limit flood), wire dependency/header audits into `ctx:gate`, and add a **Prompt-Injection / Secret-Leak adversarial suite** against our RAG + SLM pipeline.

---

### Phase 16 — ⬜ Pending *(Track A + B Capstone)*: Custom CTMQ MCP Server & Full AI EvalOps
**Why We Need It:** Unifies Deep RAG, Backend Microservices, DevOps, and AI Observability into the exact architecture cutting-edge AI engineering teams build today.

1. **⬜ 16.1 — Build Your Own Custom MCP Server (`services/ctmq-mcp-server/`)** *(Balance: Balanced Practical Lab)*
   - **Blind Spot Demystified:** **Model Context Protocol (MCP)** under the hood — JSON-RPC 2.0, `stdio` vs Streamable HTTP/SSE transports, registering **Tools**, **Resources**, and **Prompts**, and strict Zod input/output schemas.
   - **Why QA Needs It:** Understanding how AI agents actually talk to external systems (Jira, GitHub, DBs, internal tools) — and how to test MCP tool schemas, auth boundaries, and error handling.
   - **Practical Build in This Repo:** Expose our own CTMQ intelligence (`rag_query`, `affected_specs`, `selector_bandit`, `triage_analyze`, `staging_health`) as a real **MCP Server** callable directly from Antigravity or any MCP-compatible IDE!

2. **✅ 16.2 — Full AI EvalOps & Prompt Regression CI (`scripts/evalops/` + `ctx:gate --with-evalops`)** *(Phase 16.2 Complete)*
   - **Blind Spot Demystified:** Testing non-deterministic AI systems in CI — **Line-by-Line JSONL Decision Traces**, **Trajectory Evals (`Pass@1`, Rework Loops, Protocol Adherence)**, **Rubric-Based AC Faithfulness / Misread Detection (with optional Local SLM / LLM-as-a-Judge)**, **Mutation Kill Proof**, and **Human-vs-Judge Calibration**.
   - **Completed Deliverables:**
     - Fixed RAG `Recall@8` drift (`73.6% → 75.0%`, `9/9 PASS` via structural graph POM inclusion + low-rank anchor dampening).
     - Canonical Error Taxonomy & Schema (`scripts/evalops/schema.js`) + Live Append-Only JSONL Decision Trace Logger (`scripts/evalops/trace-logger.js` → `.context/eval-traces/<Ticket>.jsonl`, auto-wired into `rag-query.js`, `telemetry/emit.js`, and `heal-governor.js`).
     - Tier 1 Deterministic Trajectory Grader (`scripts/evalops/grade-trajectory.js` / `npm run eval:agent`), Tier 2 Semantic Rubric Judge (`scripts/evalops/judge-rubric.js` / `npm run eval:judge`) + Spec Mutation Kill Probe (`scripts/evalops/mutation-probe.js` / `npm run eval:mutate`), Tier 3 Human Golden Audit & Calibration (`scripts/evalops/human-audit.js` / `npm run eval:audit` + `golden-agent-set.json`), and unified `npm run eval:ops`.
     - Fail-closed `npm run ctx:gate -- --with-evalops` integration + `:5174` Live Dashboard **EvalOps** tab (5-Number AI Trust Scorecard, Live Streaming JSONL Decision Trace Viewer, Error Taxonomy breakdown & Human Audit form) verified by `npm run phase16:verify` (`8/8` positive + negative tamper proofs).

---

## 6. Master Readiness Checklist & Pending Roadmap Tracker

| Milestone / Phase | Track | Scope | Effort / Balance | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Phases 0–4** | Gen 1 Foundation | Playwright POM, 7 Agent Skills, Blueprint/Gotchas, AST Corpus, Orchestrator & Live Dashboard (`:5174`) | Foundation | ✅ Complete |
| **Phase 5** | Gen 1 RAG | 3-Corpus Chunker (Jira + Docs + Code) + BM25F + Local `int8` Vectors | Foundation | ✅ Complete |
| **Phase 6** | Gen 1 RAG | Role-Scoped Hybrid RAG (`plan-agent` vs. `script-agent`) + Reranker + `ABSTAIN` + Knowledge Graph | Foundation | ✅ Complete |
| **Phase 7** | Gen 1 Quality | Golden Eval Suite + Grounding Guard + `explorer-agent` + `npm run ctx:gate` | Foundation | ✅ Complete |
| **Phase 8** | Gen 1 Self-Heal | Heal Governor + Headless CI Triage + Selector Bandit + Counter-Examples + Intel UI + API Seeding | Foundation | ✅ Complete |
| **Phase 9** | Gen 1 Scale | Worker-Safe Auth (`setup` + `.auth/`) + LPT Sharding + Blob Merge + Extended Tags + Docker Runtime | Foundation | ✅ Complete |
| **Phase 10** | Gen 1 CI/CD | Jenkins CI/CD (`Jenkinsfile`) — Docker, `ctx:gate`, RAG PR Impact, Parallel Shards & Notifications | Foundation | ✅ Complete |
| **Phase 11.1** | Track A — Deep RAG | Agentic Multi-Hop, HyDE & Corrective RAG (CRAG) | Practical Core Upgrade | ⬜ Pending |
| **Phase 11.2** | Track A — Deep RAG | Failure-Fingerprint RAG & Auto-RCA Memory (Corpus 4) | Quick High-Impact Win | ⬜ Pending |
| **Phase 11.3** | Track A — Deep RAG | Multimodal UI Screenshot, ARIA DOM & OpenAPI/HAR RAG | Deep Engineering Sprint | ⬜ Pending |
| **Phase 11.4** | Track A — Deep RAG | GraphRAG Community Summaries (RAPTOR), Temporal Decay & AC-to-Test Drift Detector | Deep Architectural Upgrade | ⬜ Pending |
| **Phase 12.1** | Track B — AI Blind Spots | Hugging Face Deep Dive Workbench (Tokenizers, Zero-Shot, NER PII Redaction, Quantization) | Quick Practical Win | ⬜ Pending |
| **Phase 12.2** | Track B — AI Blind Spots | Local SLMs Sidecar (Ollama / GGUF / JSON-Schema Structured Triage & Summaries) | Balanced Practical Lab | ⬜ Pending |
| **Phase 12.3** | Track B — AI Blind Spots | LangChain & LangGraph Stateful CRAG + Triage Agent with Live Trace UI | Balanced Practical Lab | ⬜ Pending |
| **Phase 12.4** | Track B — AI Blind Spots | Real Vector DB (Qdrant via Docker) + Metadata Filtering & Benchmark vs `.i8` | Quick Practical Win | ⬜ Pending |
| **Phase 13.1** | Track B — Backend Blind Spots | QA API Microservices (`rag-service`, `triage-service`, `qa-gateway` + Swagger/JWT/Redis/Circuit Breaker) | Balanced Practical Lab | ⬜ Pending |
| **Phase 13.2** | Track B — Backend Blind Spots | Inbound & Outbound Webhook Hub (HMAC-SHA256, Replay Guard, Idempotency, Retries & DLQ) | Quick High-Impact Win | ⬜ Pending |
| **Phase 13.3** | Track B — Backend Blind Spots | Message Queues & Async Workers (Redis + BullMQ Job Processing + Live Progress) | Balanced Practical Lab | ⬜ Pending |
| **Phase 13.4** | Track B — Backend Blind Spots | GraphQL Intelligence Endpoint + Consumer-Driven Contract Testing (OpenAPI / Pact) | Quick Practical Win | ⬜ Pending |
| **Phase 14.1** | Track B — DevOps Blind Spots | GitHub Actions CI/CD, Matrix Builds, PR Bot & Container Registry (`ghcr.io`) | Quick High-Impact Win | ⬜ Pending |
| **Phase 14.2** | Track B — DevOps Blind Spots | Multi-Stage Builds, Blue-Green / Canary Traffic Split & Auto-Rollback on Playwright Smoke Fail | Balanced Practical Lab | ⬜ Pending |
| **Phase 14.3** | Track B — DevOps Blind Spots | Runtime Feature Flags & Kill Switches (API + Dashboard + Flag ON/OFF Test Matrix) | Quick Practical Win | ⬜ Pending |
| **Phase 14.4** | Track B — DevOps Blind Spots | Infrastructure as Code (Terraform Docker Provider: `init → plan → apply → drift → destroy`) | Balanced Practical Lab | ⬜ Pending |
| **Phase 15.1** | Track B — SRE/Sec Blind Spots | Observability Trinity (OpenTelemetry Traces + Prometheus Metrics + Grafana Dashboard) | Balanced Practical Lab | ⬜ Pending |
| **Phase 15.2** | Track B — SRE/Sec Blind Spots | Performance, Load & Chaos Engineering (`k6` Load Suite + Fault-Injection Middleware) | Quick Practical Win | ⬜ Pending |
| **Phase 15.3** | Track B — SRE/Sec Blind Spots | AppSec, Auth Internals & AI Security Gates (JWT/OAuth2, OWASP Headers, Prompt-Injection Suite) | Quick High-Impact Win | ⬜ Pending |
| **Phase 16.1** | Track A+B Capstone | Build Your Own Custom CTMQ MCP Server (JSON-RPC 2.0 Tools & Resources) | Balanced Practical Lab | ⬜ Pending |
| **Phase 16.2** | Track A+B Capstone | Full AI EvalOps & Live JSONL Decision Traces (`eval:ops`, `ctx:gate --with-evalops`, `:5174` EvalOps UI) | Deep Engineering Sprint | ✅ Complete |

---

## 7. "What's Pending in the Roadmap?" — Assistant Review Protocol

Whenever the user asks **"what's pending in the roadmap?"**, **"what should we build next?"**, or **"check the roadmap"**, the assistant must:
1. Read `context_docs/framework_roadmap.md` Section 6 (Master Readiness Checklist) and inspect what is `✅ Complete` vs `⬜ Pending` (and cross-check `package.json` / repo directories to verify actual state).
2. Summarize progress concisely by track (**Track A — Deep RAG** vs **Track B — IT Industry Blind Spots**).
3. Recommend **2–3 balanced, practical next options** (never overwhelming with all 20 items at once):
   - **Recommended Balanced Pick** (best combination of practical QA value + manageable scope + prerequisites already satisfied),
   - **Quick Practical Win** (can be built, tested, and understood in one focused session), and
   - **Deep Dive Option** (if the user wants to push Deep RAG or distributed architecture further).
4. Before writing any code for the chosen sub-phase, always walk through **Concept Inside (Demystify the Buzzword) → Current Drawback → Practical Design in This Repo → Build & Automated Verification**.
