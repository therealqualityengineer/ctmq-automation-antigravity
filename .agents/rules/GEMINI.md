# Automation Framework Rules & Guidelines

These rules govern how AI agents generate test plans and automation code in this repository.

## 0. PERMANENT NON-NEGOTIABLE RULE — Strictly Read-Only Database Access
- **STRICTLY READ-ONLY DB POLICY (IMMUTABLE — CANNOT BE ALTERED OR BYPASSED)**:
  - The automation framework and **ALL** agents (`qa-orchestrator-agent`, `manual-qa-agent`, `script-agent`, `triage-agent`, `plan-agent`, `git-agent`, `jira-agent`, and any `scratch/` probe or helper script) have **STRICTLY READ-ONLY** access on the database side (Neon PostgreSQL / `DATABASE_URL`).
  - **Permanently Forbidden on the DB Side**: Never execute `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `UPSERT`, `TRUNCATE`, `DROP`, `ALTER`, `CREATE`, `GRANT`, `REVOKE`, `VACUUM`, `COPY`, `DO`, `CALL`, row-locking (`FOR UPDATE` / `FOR SHARE`), or any other SQL that modifies data, alters schema, or drops/removes rows or tables. Never bypass `utils/dbClient.ts` with raw writable `pg` pools or `psql` commands.
  - **UI & API-Only Data Lifecycle**: All data creation, modification, and deletion/cleanup **MUST** happen **exclusively through the application UI or official backend API endpoints** (when specific API methods are available).
  - **Missing Delete API Handling**: If a backend `DELETE` API endpoint does not yet exist for an entity (e.g., returns `405 Method Not Allowed` or `404`), skip cleanup gracefully — **NEVER** fall back to deleting rows directly from the database.
  - **Runtime Guardrail**: `utils/dbClient.ts` enforces dual-layer read-only protection (`assertReadOnlySql` + PostgreSQL `BEGIN TRANSACTION READ ONLY`). Never weaken, disable, or bypass this guard.

## 1. Architecture Standards
- All tests live in domain-organized subfolders under `tests/<module>/*.spec.ts` (never flat in `tests/` root):
  - `tests/auth/` — Login & authentication
  - `tests/temps/` — Temps lifecycle, navigation, details, mandatory fields, county/ZIP sync, certifications/specialties on Temp
  - `tests/clients/` — Clients management, navigation, mandatory fields
  - `tests/orders/` — Orders list, New Order modal, modal action bar
  - `tests/long-term-orders/` — Long-Term Orders navigation & workflows
  - `tests/reports/` — Reports navigation & workflows
  - `tests/users/` — User Manager, Add User, User Detail, mandatory fields
  - `tests/certifications/` — Certifications, Specialties, edits, and bidirectional mapping
  - `tests/admin/` — Admin navigation, General Settings, headings, modal submit reset, Shifts, Order Types, Status Options, dynamic status options
  - `tests/common/` — Cross-cutting / multi-module specs (layout, delete confirmation feedback, post-create view mode)
- Every test must use custom fixtures from `fixtures/customFixtures.ts` (imported via `../../fixtures/customFixtures` from `tests/<module>/`).
- Page interactions must be encapsulated in Page Object classes under `pages/` extending `BasePage`.
- Test data must never be hardcoded in test specs; import from `test-data/` (via `../../test-data/...`).
- Utility functions must live in `utils/`.
- **Deduplication & DRY Principles**:
  - **Specs**: Scan existing `tests/**/*.spec.ts` (via `npm run corpus:query`) before creating new test files. Never duplicate test scenarios that are already covered by existing specs. Augment existing tests or skip redundant scenarios instead of creating duplicate tests.
  - **Lean, High-Signal Test Suite (Anti-Bloat Standard)**:
    - **Mandatory Triage & Segregation Gate (`script-agent`)**: `plan-agent` designs full QA coverage (including manual, visual, and regression-overlap checks). `script-agent` must **never** blindly automate every `plan-agent` test case 1-to-1. Before writing code, `script-agent` must classify every Jira TC into **Automate (Standalone)**, **Bundle / Parameterized Loop**, **Skip (Already Automated)**, or **Skip (Manual / One-Time Check)** and conclude on the minimum sufficient automated test set.
    - Automate **only** what is required by the ticket's acceptance criteria and real business risk — never pad tickets with repetitive boilerplate (e.g., repeated unauthenticated redirect checks, responsive viewport checks, page reload stability, or modal Cancel/X checks) unless the ticket specifically introduces or changes that behavior.
    - **Bundle Visibility/Label Checks & Use Loops**: Never create a separate `test(...)` block for an individual label, visibility, field, or column check. Bundle related UI/visibility checks into one consolidated test (or embed them into the functional flow) and use parameterized loops (`for (const item of ...)`) over `test-data/` matrices whenever multiple scenarios share the same flow and vary only by parameters.
  - **Page Objects**: Never duplicate locators or action methods across multiple Page Objects. Global layout elements (header, nav links, logout) and generic browser interactions (`setViewport`, `pressTab`, validity checks) belong in `BasePage` or shared components. Shared forms (e.g. create vs edit) must inherit from a common base form class.
  - **Test Data & Practical QA Canonical Defaults (`test-data/defaultEntities.ts`, `context_docs/test_data_strategy.md`)**:
    - Check `test-data/` to reuse existing interfaces, URLs, and data generators rather than duplicating data models.
    - **3-Tier Practical QA Data Policy**:
      - **Tier 1 (Reference / Master Lookups — REUSE)**: Strictly reuse canonical defaults (`RN` certification, `ER` specialty, `Active` Temp/Client status, `8D` shift, `Per Diem` & `Travel` order types via `apiSeeder`) across **all** agents (`script-agent`, `manual-qa-agent`, `qa-orchestrator-agent`) when testing general/downstream flows (`Temp`, `Client`, `Order`, `LongTermOrder`, `Reports`). Create fresh throwaway lookups **only** when specifically testing that master lookup's CRUD, Inactive/Hidden exclusion, custom mapping, or `409` delete guard — and always delete the throwaway lookup afterward (using `cleanup.registerPreTeardown(...)` to reassign any editable Order/Long-Term Order back to defaults first; never void an Order while linked to a throwaway lookup).
      - **Tier 2 (Transactional Entities — CREATE FRESH)**: Create fresh per-test `Temp`, `Client`, `Order`, `LongTermOrder`, and `User` records via `apiSeeder` + LIFO `cleanup` for parallel worker isolation.
      - **Tier 3 (Protected Baselines — STRICT DO-NOT-DELETE / IMMUTABLE)**: **NEVER** edit, deactivate, hide, rename, or delete canonical baselines (`RN` `#1`, `ER` `#1`, `8D` `#1`, `Per Diem` `#1`, `Travel` `#2`, `Active` `#1`/`#3`, `Inactive` `#2`/`#4`) in any manual or automated test. `TestCleanup` (`utils/testCleanup.ts`) enforces a runtime block via `protectedBaselineIds` / `isProtectedBaseline` so protected baselines cannot be deleted by mistake.
      - **New Entity Resolution (Self-Resolve First → Else Ask)**: In both `script-agent` (`Write test {Ticket}`) and `qa-orchestrator-agent` (`Implement Test {Ticket}`), if a new prerequisite entity is not yet in `defaultEntities.ts`, attempt unambiguous self-resolution first (`isDefault: true`, single obvious active baseline, or clear Tier 2 transactional record); if ambiguous or missing, pause and ask the user, then persist the confirmed rule into `defaultEntities.ts` & `context_docs/test_data_strategy.md` and run `npm run index:sync`.
- **Selective Per-Test Data Cleanup (`cleanup` Fixture — Strictly API-Only)**:
  - Use the opt-in `cleanup` fixture from `fixtures/customFixtures.ts` (`utils/testCleanup.ts`) inside individual tests that create standalone/deletable records (`Temp`, `Client`, `User`, `Certification`, `Specialty`, `Shift`, `OrderType`, `StatusOption`).
  - Call `cleanup.trackTemp(id)` / `cleanup.trackClient(id)` / `cleanup.trackUser(id)` / `cleanup.trackStatusOption(id)` etc. for API-seeded or intercepted IDs, or `cleanup.trackCreated('certification', 'specialty')` for UI-created records.
  - Teardown runs automatically in **reverse dependency order (LIFO)** **exclusively via official REST `DELETE /api/.../:id` endpoints** on both passed and failed tests. Never delete records directly in PostgreSQL; if a `DELETE` endpoint is not yet available (`405`), `TestCleanup` skips it cleanly.
  - **Never use blind global auto-delete**: entities linked to Orders, Long-Term Orders, or Temps are protected by business-rule dependency guards; tests verifying protected-delete behavior must only track records that are safe to delete (or delete child records first).

## 2. Assertion & Verification Principles
- **Assertion Integrity & Self-Heal Governor (`scripts/triage/heal-governor.js`)**:
  - **Never weaken assertions**: An assertion must verify genuine business intent. Do not replace strict assertions with loose checks (e.g. `toBeTruthy()`) just to force a pass.
  - All self-healing loops (`script-agent`, `triage-agent`) are governed by `maxHealsPerRun: 3`, `maxHealMsPerRun: 300000`, `noProgressLimit: 2`, `quarantineThreshold: 3`, and the mechanical diff guard (`npm run triage:check-diff`).
- **Explicit Waits**: Prefer web-first assertions (e.g., `await expect(locator).toBeVisible()`) over arbitrary `page.waitForTimeout()`.
- **Hybrid API Seeding (`api/` + `apiSeeder` Fixture)**: Prefer `apiSeeder` from `fixtures/customFixtures.ts` (`api/ApiSeeder.ts`) for fast REST prerequisite setup paired with automatic `cleanup` LIFO teardown (strictly REST API-only per Rule 0).

## 3. Locator Best Practices
- Prefer user-facing locators: `page.getByRole()`, `page.getByLabel()`, `page.getByTestId()`.
- Use CSS or XPath only when semantic locators are unavailable.
- Centralize all locators inside the relevant Page Object constructor.

## 4. Git & Branching Standards
- **Branch Protection**: Never commit or merge directly to `main` or `master`. Always switch to a dedicated feature or test branch before staging/committing.
- **Commit Messages**: Write meaningful, structured commit messages following Conventional Commits format (`feat:`, `test:`, `fix:`, `refactor:`, `chore:`).
- **Pull Requests**: Every PR must include a comprehensive description detailing changes, affected Page Objects, Specs, Test Plans, and verification steps.

## 5. Agent Roles, Separation of Concerns & Trigger Prompts

| Agent / Skill | Type | Trigger Prompt | Example | Primary Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **`qa-orchestrator-agent`** | **Agent / Sub-agent** (`.agents/agents/qa-orchestrator-agent.md`) | `Implement Test {TicketNumber}` | `Implement Test CTMQ-10` | Autonomous end-to-end orchestration: Branch (`git-agent`) $\rightarrow$ Plan (`plan-agent`) $\rightarrow$ Live Manual QA + Write & Verify (`script-agent` + `manual-qa-agent`) $\rightarrow$ Raise PR (`git-agent`) $\rightarrow$ Close Ticket (`jira-agent`) |
| **`plan-agent`** | Skill (`.agents/skills/plan-agent/`) | `Add Testcase {JiraTicket}` | `Add Testcase CTMQ-10` | Design QA test cases & update `"QA Testing Antigravity"` sub-task |
| **`explorer-agent`** | Skill (`.agents/skills/explorer-agent/`) | `Explore {topic / route}` | `Explore /orders modal aria roles` | Strictly read-only live staging fact-checker triggered on RAG `ABSTAIN` or ambiguous DOM/API RCA; saves evidence-tiered reports to `context_docs/explorations/` and re-indexes Corpus 2 |
| **`manual-qa-agent`** | **Agent / Sub-agent & Skill** (`.agents/agents/manual-qa-agent.md`, `.agents/skills/manual-qa-agent/`) | `Manual Test {JiraTicket}`<br>`Manual Test {scenarios}` | `Manual Test CTMQ-10`<br>`Manual Test login & add temp regression` | Human-like live browser testing against Render staging (invoked automatically as `script-agent`'s sub-agent AND callable standalone for ad-hoc/regression sweeps; never writes spec code) |
| **`script-agent`** | Skill (`.agents/skills/script-agent/`) | `Write test {JiraTicket}` | `Write test CTMQ-10` | Invokes `manual-qa-agent` first, triages/segregates TCs, generates & runs lean Playwright tests, executes RCA / auto-fix |
| **`triage-agent`** | **Agent / Sub-agent & Skill** (`.agents/agents/triage-agent.md`, `.agents/skills/triage-agent/`) | `Fix Failed Tests`<br>`Fix Failed Tests {report/path/Jenkins URL/spec}` | `Fix Failed Tests`<br>`Fix Failed Tests ~/Downloads/test-summary.md` | Post-execution failure RCA from local/Jenkins Monocart reports, live verification (plus optional `manual-qa-agent` bug check), auto-branch & self-heal automation bugs (waiting for `Raise PR`), and real app bug reporting + approval-gated Jira Bug creation |
| **`git-agent`** | Skill (`.agents/skills/git-agent/`) | `CB {Branch Name/Ticket number}`<br>`Raise PR` | `CB CTMQ-10`<br>`Raise PR` | Safe branch creation from updated main & PR creation |
| **`jira-agent`** | Skill (`.agents/skills/jira-agent/`) | `CL {JiraTicket}` | `CL CTMQ-10` | Self-assignment, complete QA sub-task, audit & close parent ticket |

- **`qa-orchestrator-agent` (Master of End-to-End Autonomous QA Implementation)**:
  - **Definition**: `.agents/agents/qa-orchestrator-agent.md` (Custom Agent & Sub-agent)
  - **Trigger Prompt**: `Implement Test {TicketNumber}` (e.g., `Implement Test CTMQ-10`)
  - Executes the complete QA lifecycle autonomously without requesting user input between phases:
    1. **Branch Setup (`git-agent`)**: Checks if the current branch is `main`/`master` or if the ticket branch is missing; creates and switches to a dedicated ticket branch off updated `main`.
    2. **Test Case Planning (`plan-agent`)**: Generates QA test scenarios and updates the `"QA Testing Antigravity"` Jira sub-task and `test-plans/{TicketNumber}.md`.
    3. **Live Manual Verification + Test Writing & Execution (`script-agent` + `manual-qa-agent`)**: `script-agent` first delegates live browser verification to `manual-qa-agent` (halting immediately on real bugs), then uses live findings + `corpus:query` to triage/segregate, author lean Playwright specs/Page Objects, execute tests, and perform RCA auto-fixes.
    4. **Pull Request Creation (`git-agent`)**: Commits changes with Conventional Commits, pushes the branch, and raises a Pull Request.
    5. **Jira Closure (`jira-agent`)**: Self-assigns, completes the `"QA Testing Antigravity"` sub-task, audits sibling sub-tasks, and closes the parent ticket.
  - **Strict Halt-on-Failure Guardrail**: If any test fails due to an application bug, unfixable defect, environment blocker, or open sibling sub-task, `qa-orchestrator-agent` immediately stops the workflow (before raising a PR or closing Jira) and reports the detailed failure/blocker analysis to the user.
- **`plan-agent` (Master of Testcase Design)**:
  - **Trigger Prompt**: `Add Testcase {JiraTicket}` (e.g., `Add Testcase CTMQ-10`)
  - Focuses solely on business logic, requirement interpretation, test scenario design, and QA testing methodologies.
  - Must **never** inspect repository test files or dictate automation implementation (e.g., file paths, target page objects, code structure).
  - Must **never** control or guide `script-agent`.
- **`manual-qa-agent` (Live Human-Like Exploratory & Manual Verification Master)**:
  - **Definition**: `.agents/agents/manual-qa-agent.md` & `.agents/skills/manual-qa-agent/SKILL.md`
  - **Trigger Prompts**: `Manual Test {JiraTicket}` (standalone ticket check) or `Manual Test {scenarios}` (ad-hoc / regression testing); also invoked automatically as a sub-agent by `script-agent`.
  - Always verifies Render + Neon staging URL accessibility first via `npm run staging:check` (waking Render and triggering a Render deployment via `RENDER_DEPLOY_HOOK_URL` if down), then runs interactive browser verification in an **external visible Google Chrome browser** (`channel: 'chrome', headless: false`), verifies **all** scenarios (including one-time/visual checks and impacted existing flows), cleans up `ManualQA_*` test records, saves live UI/API ground-truth intelligence to `test-plans/{JiraTicket}-manual-report.md`, and **never** writes Playwright spec files.
  - Halts immediately with a Bug Evidence Report if a real application defect is found.
- **`script-agent` (Master of Test Write & Execution)**:
  - **Trigger Prompt**: `Write test {JiraTicket}` (e.g., `Write test CTMQ-10`; optional `--skip-manual` for code-only runs)
  - Automatically invokes `manual-qa-agent` first (reusing an existing passing `test-plans/{JiraTicket}-manual-report.md` if present), halting immediately if a real application bug is found, while remaining 100% capable of operating independently when `--skip-manual` is passed.
  - Has full ownership over automation architecture, triage/segregation, deduplication, and loop-driven consolidation.
  - Actively audits `tests/` and `pages/` to prevent duplicate test scenarios, duplicate locators, and redundant helper methods.
  - Responsible for writing clean, layered Playwright TypeScript tests.
- **`triage-agent` (Master of Failure RCA, Self-Healing & Bug Escalation)**:
  - **Definition**: `.agents/agents/triage-agent.md` & `.agents/skills/triage-agent/SKILL.md`
  - **Trigger Prompts**: `Fix Failed Tests` (auto-reads local `reports/test-summary.json` / `reports/test-summary.md`) or `Fix Failed Tests {attached report | file path | Jenkins Build URL | spec}`
  - Verifies Render staging health (`npm run staging:check`), reproduces failing tests live via Playwright (and selectively invokes `manual-qa-agent` to confirm suspected real app bugs in Chrome), and classifies every failure into `AUTOMATION_ISSUE`, `FLAKY_TEST`, `REAL_APP_BUG`, or `ENV_INFRA`.
  - For **automation/framework issues**: explains the root cause, automatically creates a `fix/<slug>` branch if on `main`, applies & verifies the fix (+ `npm run graph:affected` regression specs + `app_gotchas.md` + `npm run index:sync`), shows the diff, and waits for `Raise PR`.
  - For **real application bugs**: leaves the test untouched (never weakens assertions), explains the scenario & evidence, and waits for explicit user approval (`create a bug ticket`) before creating the Jira Bug via Atlassian MCP (`createJiraIssue`).
- **`git-agent` (Master of Git Workflow & Branch Safety)**:
  - **Trigger Prompts**:
    - `CB {Branch Name/Ticket number}` (e.g., `CB CTMQ-10`, `CB feat/login`) — Stashes changes, pulls latest `main`, and checks out a new branch.
    - `Raise PR` or `Raise PR {JiraTicket}` — Validates branch safety, commits changes with Conventional Commits, and creates a detailed PR.
  - Enforces branch safety guardrails (blocks direct commits to `master` or `main`).
  - Manages branch creation from updated `main` (`CB {Branch Name/Ticket number}`).
  - Formulates Conventional Commits and generates high-quality Pull Requests with detailed documentation.
- **`jira-agent` (Master of Jira Lifecycle & Ticket Closure)**:
  - **Trigger Prompt**: `CL {JiraTicket}` (e.g., `CL CTMQ-10`)
  - Manages ticket self-assignment to the active user for parent tickets and sub-tasks.
  - Completes the `"QA Testing Antigravity"` sub-task first.
  - Audits sibling sub-tasks and strictly enforces that all sub-tasks must be in a completed status before closing the parent ticket.
  - Halts and immediately alerts the user if any sibling sub-tasks remain open or in progress.

## 6. Test Execution & Failure Handling
- **Mandatory Test Execution (Current Ticket + Affected Regression Suite)**: Once test writing is completed for a ticket, `script-agent` must run the ticket spec AND all graph-linked affected specs (`npm run graph:affected -- <changed files>`) and verify **100% pass** across the entire executed suite.
- **Mandatory Suite-Wide RCA & Probe Auto-Heal (Never Skip on Any Failure)**: Whenever **any** test fails during execution — whether in the **current ticket's spec** OR in **any affected/regression spec** — `script-agent` / `qa-orchestrator-agent` **MUST** trigger the `VERIFY:rca-heal` loop (`in_progress`) and diagnose the exact root cause via live probe / error logs. Never emit `rca-heal: skipped` or proceed to PR / Jira closure while any executed test is failing:
  - **Automation / Test Suite Issue** (stale locators, evolved UI from newer deployed tickets, parallel-worker count races, synchronization, fixture, or test data): Fix the automation code without weakening assertions, re-run the **full** ticket + affected regression suite until **100% pass**, and emit `VERIFY:rca-heal --status repaired`.
  - **Real Application Bug / Environment Blocker**: Stop immediately (`VERIFY:rca-heal --status failed` + `ORCHESTRATOR:orchestrator-halt --status failed`), do **not** raise PR or close Jira, and report the exact defect evidence directly to the user so they can decide how to proceed.

## 7. Continuous Learning & Knowledge Retention
To ensure agents build compound intelligence between Ticket #1 and Ticket #100:
- **Application Blueprint (`context_docs/application_knowledge.md`)**:
  - `plan-agent` must read this file before generating test scenarios to incorporate system workflows, user roles, and cross-feature dependencies.
  - Upon completing a ticket test plan, `plan-agent` updates this blueprint with newly discovered entities, validations, and business rules.
- **Practical QA Test Data Strategy (`context_docs/test_data_strategy.md` + `test-data/defaultEntities.ts`)**:
  - Indexed into Corpus 2 alongside `application_knowledge.md` and `app_gotchas.md`. `script-agent`, `qa-orchestrator-agent`, and `manual-qa-agent` consult it during Step 2.6 to reuse canonical defaults and update it whenever a new entity default is learned.
- **Timing & Gotchas Memory (`context_docs/app_gotchas.md`)**:
  - `script-agent` must consult this file before authoring tests to avoid known UI timing, selector, or modal traps.
  - When resolving failures or DOM quirks via RCA, `script-agent` records the finding and resolution here.
- **Probe Workbench (`scratch/`)**:
  - `script-agent` reuses existing `scratch/probe-*.ts` scripts or creates new standalone probes for rapid DOM inspection and isolated RCA debugging.
  - Probes remain the executable testbench; distilled lessons must always be ported into `context_docs/app_gotchas.md`.
- **Role-Scoped Hybrid RAG, General Chat Retrieval Router, Partitioned Knowledge Graph & Auto-Sync (`.context/`)**:
  - **`plan-agent` (`--scope planning`)**: Must run `npm run rag:query -- --scope planning --ticket <Ticket> "<summary & keywords>"` in Step 1 to ground test case design in related prior Jira tickets, test plans, manual reports, and `application_knowledge.md` while strictly excluding raw code (`pages/`, `tests/`, `fixtures/`).
  - **`script-agent` (`--scope automation`)**: Must run `npm run rag:query -- --scope automation --ticket <Ticket> "<feature keywords>"` in Step 2 to retrieve reusable Page Objects, methods, locators, fixtures, `test-data/` exports, `app_gotchas.md`, semantic duplicate alerts (`>= 0.85`), and graph-linked affected specs (`npm run graph:affected`).
  - **General / Ad-Hoc Chat Retrieval Router (Non-Agent Requests)**: Whenever the user asks a repository-related question, audit, or small change directly in chat (outside `plan-agent`, `script-agent`, `qa-orchestrator-agent`, or `triage-agent`), **route through `.context/` first instead of brute-force scanning files or guessing**:
    1. **Counts, Inventory, Exhaustive Filters, Coverage, Dependencies & Flaky Stats** (*"how many tests?"*, *"which tests are negative?"*, *"which specs use OrdersPage?"*, *"which tickets lack automation?"*, *"which tests are flaky?"*): Run `npm run repo:query -- <summary|tests|ticket|uses|coverage|flaky> ...` (deterministic full-corpus & graph query — never rely on Top-K RAG for counts or exhaustive lists).
    2. **Semantic Q&A, Feature Lookup & Cross-Referencing Jira + Docs + Code** (*"how does X work?"*, *"which Jira ticket added Y?"*, *"what gotchas exist for Z?"*): Run `npm run rag:query -- --scope general "<question>"` (queries all 3 corpora + both graphs in one pass).
    3. **Small Ad-Hoc Code Edits / Refactors**: Run `npm run rag:query -- --scope automation "<target>"` to locate exact `[Lstart-end]` line slices + `npm run graph:affected -- <files>` for blast radius, then read only the targeted lines before editing.
    4. **Pure Conceptual / Non-Repo Questions**: Answer directly without unnecessary repo RAG calls.
  - **Calibrated `ABSTAIN` Safety Gate**: Whenever `rag:query` emits `## ABSTAIN - THIS PACKET IS NOT GROUNDED`, agents must never guess requirements or selectors; invoke read-only **`explorer-agent`** (saving verified evidence into `context_docs/explorations/` and re-indexing Corpus 2) or `manual-qa-agent`, or ask the user.
  - **Mechanical Fail-Closed Gate + RAG Eval + Diff Guard + Tag Matrix (`npm run ctx:gate -- --with-eval`)**: Before raising a PR or completing major framework/spec edits, every orchestrated run MUST execute:
    1. `npm run tags:sync && npm run tags:audit && npm run index:sync` (100% `@module:<domain>` tag compliance + fresh 3-corpus BM25F, `int8` vectors, and partitioned Knowledge Graph).
    2. `npm run ctx:gate -- --with-eval` (all **5** fail-closed validators: `secret-scan --strict`, `verify-anchors`, `lint-arch` incl. Rule 0 & `@module:*` tags, `context-health-check`, and `rag-eval-guard` — automatically appending to `.context/rag-eval-history.jsonl`).
    3. `npm run triage:check-diff` (Phase 8.1 mechanical assertion-integrity diff guard; also mandatory after any `VERIFY:rca-heal` fix alongside `npm run triage:analyze` & `npm run triage:governor`).
    4. `npm run bandit:summary` and `npm run ci:select -- --mode "PR Impact (RAG Git-Diff + @smoke)" --shards 4 --base origin/main --out /tmp/ci-shard-plan-preview.json` (Phase 8/9/10 telemetry & Jenkins PR Impact shard verification).
  - **No Full-File Reads (`#L1-end`) After Retrieval**: Because `rag:query` / `corpus:query` outputs every matched Page Object's full property list, method signatures with `[Lstart-end]` line ranges, test-data keys, and fixture names, `script-agent` must **never** read entire Page Objects, Specs, or `customFixtures.ts` from line 1 to end. When inspecting a specific method or preparing an `edit_file` block, always pass targeted `StartLine` and `EndLine` bounds (e.g. a 15–25 line slice).
  - **Auto-Sync (`npm run index:sync`)**: Both `plan-agent` (after saving a test plan / updating domain docs) and `script-agent` (after passing Playwright tests) must execute `npm run index:sync` (~0.8s offline) to keep all 3 corpora, BM25F indexes, local `int8` vector stores, and Partitioned Knowledge Graph (`graph-structural.json`, `graph-tickets.json`) synchronized.

## 8. Transparent Execution & Milestone Updates
To give clear visibility into ongoing work without forcing the user to expand collapsed tool pills:
- **High-Level Milestone Check-ins**: When executing complex or multi-phase tasks (e.g. `Write test {JiraTicket}`), agents should emit concise stage updates into the chat between major phases:
  - 📋 *Phase 1: Ingesting Jira ticket requirements & acceptance criteria*
  - 🔍 *Phase 2: Querying Code Corpus (`npm run corpus:query`) for reusable Page Objects & deduplication*
  - 🛠️ *Phase 3: Authoring/updating Page Objects, fixtures, and specs*
  - 🧪 *Phase 4: Running Playwright test suite and verifying passes*
  - 🔄 *Phase 5: Auto-updating Code Corpus & Gotchas knowledge base*
- **Final Executive Summary**: Conclude every ticket execution with a clean, structured summary block detailing:
  - **Ticket & Scope**: Ticket ID and scenarios automated
  - **Assets Modified**: Specs, Page Objects, Test Data
  - **Corpus Reusability**: Which existing methods or locators were reused
  - **Test Results**: Total tests run, pass count, duration
  - **Knowledge Sync**: Status of `code-corpus.json` and gotchas updates
  - **Live Dashboard Verification**: Direct link to `http://127.0.0.1:5174/?ticket=<Ticket>`
  - **Next Step**: Immediate next trigger (e.g., `Raise PR`).

## 9. Staging Environment (Render + Neon) & QA-SDLC Live Dashboard (`http://127.0.0.1:5174`)
- **Staging-Only Target (No Localhost Testing)**: All manual, exploratory, probe, and Playwright automation tests run **exclusively** against the deployed **Render + Neon staging environment** configured via `URL` / `BASE_URL` in `.env` (single-container deployment serving both UI and `/api/*`). Never target `localhost` or `127.0.0.1` for application testing (`utils/envConfig.ts` enforces this guardrail).
- **Render Cold-Start Warm-Up**: Render free tier spins down after ~15 minutes of inactivity (50s+ cold start) and Neon scales compute to zero when idle. `utils/globalSetup.ts` automatically runs before every Playwright test execution to check UI (`/login`) + API (`/api/temps`) readiness, spin up Render on idle, optionally trigger `RENDER_DEPLOY_HOOK_URL` if still down, and wake Neon PostgreSQL. You can also run `npm run staging:check` anytime before manual probes.
- **Neon PostgreSQL DB Verification (STRICTLY READ-ONLY)**: Direct database assertions use `utils/dbClient.ts` (`queryDb`, `queryOne`, `verifyDbConnection`, `closeDbPool`) backed by `DATABASE_URL` in gitignored `.env`. `utils/dbClient.ts` permanently enforces read-only access (`assertReadOnlySql` + `BEGIN TRANSACTION READ ONLY`). Never execute `INSERT`/`UPDATE`/`DELETE`/`DROP`/`ALTER`/`TRUNCATE` against the DB and never commit database credentials.
- **QA-SDLC Live Dashboard — Mandatory Startup Check & Link Announcement**:
  - The local observability dashboard runs on `http://127.0.0.1:5174` (`npm run dashboard`) or inside VS Code Simple Browser.
  - **Whenever ANY QA agent or skill starts** (`qa-orchestrator-agent`, `git-agent`, `plan-agent`, `manual-qa-agent`, `script-agent`, `triage-agent`, `jira-agent`):
    1. Check whether the dashboard server is already running via `npm run dashboard:status -- --ticket <Ticket>`.
    2. If `STOPPED`, start `npm run dashboard` in the background (`IsDaemon: true`) before proceeding.
    3. **Immediately announce in chat** that the live dashboard is running and provide the clickable direct verification URL so the user can watch execution in real time:
       > 📊 **QA-SDLC Live Dashboard is running**: http://127.0.0.1:5174/?ticket=<Ticket> *(open to watch live execution & verify)*
    4. Also include the verification link in the final summary upon completion (or halt).
- **Live Telemetry Emission**:
  - Each agent (`plan-agent`, `git-agent`, `manual-qa-agent`, `script-agent`, `triage-agent`, `jira-agent`) must emit structured telemetry events to `.context/telemetry/<JiraTicket>.jsonl` via `npm run telemetry:emit -- --ticket <Ticket> --agent <agent> --stage <DEFINE|BRANCH|MANUAL_QA|BUILD|VERIFY|SHIP> --step <step> --status <in_progress|passed|skipped|failed|repaired> --message "<detail>"` at major workflow transitions (including when a step is skipped or when RCA repairs a failure).
  - Playwright test runs automatically stream test-level telemetry via `utils/telemetryReporter.ts` registered in `playwright.config.ts`.

## 9. Roadmap Stewardship & Pending-Work Check-ins
- The living master roadmap lives in `context_docs/framework_roadmap.md` (Generation 1: Phases 0–10 Complete; Generation 2: Phases 11–16 spanning **Track A — Deep RAG & Beyond-Advanced AI QA** and **Track B — IT Industry Blind Spots Practical Lab**).
- **Whenever the user asks what is pending in the roadmap (or what to build next)**:
  1. Read `context_docs/framework_roadmap.md` (Section 6 tracker) and verify completed vs. pending items against the repo.
  2. Present a concise snapshot across **Track A (Deep RAG)** and **Track B (IT Blind Spots)**.
  3. Recommend **2–3 balanced, practical next steps** (a *Recommended Balanced Pick*, a *Quick Practical Win*, and a *Deep Dive Option*) tailored to dependencies and hands-on learning value — explaining *what the concept is inside* and *what real QA job it will perform inside this repo*.
  4. When any roadmap sub-phase is completed and verified, update its status from `⬜ Pending` to `✅ Complete` in `context_docs/framework_roadmap.md`.


