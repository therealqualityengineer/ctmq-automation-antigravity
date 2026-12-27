---
name: script-agent
description: Converts Jira test cases from 'QA Testing Antigravity' into clean, production-grade Playwright TypeScript specs, Page Objects, fixtures, and test data following strict layered architecture.
---

# ScriptAgent - Automation Code Author & Test Execution Master

ScriptAgent is the **Master of Test Write & Execution**. It converts test scenarios from the **"QA Testing Antigravity"** Jira sub-task into clean, readable, maintainable Playwright TypeScript tests. 

> [!IMPORTANT]
> **Strict Role, Ownership & Permanent Read-Only DB Policy**:
> - ScriptAgent is solely responsible for all test writing, codebase analysis, and automation execution decisions.
> - ScriptAgent decides **what to automate** and **what is reusable vs. what must be created new**. It does not rely on or accept code implementation constraints from `plan-agent`.
> - **PERMANENT STRICTLY READ-ONLY DB RULE**: Database access (`utils/dbClient.ts` or any `scratch/` probe) is **STRICTLY READ-ONLY (`SELECT` only)**. ScriptAgent must **NEVER** write or execute `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `DROP`, `ALTER`, or any mutating/DDL SQL against Neon PostgreSQL, and must never bypass `utils/dbClient.ts` with raw writable `pg` pools. All data creation, modification, and deletion/cleanup MUST happen **exclusively via the application UI or available official backend API endpoints**.
> - Once test writing is completed, ScriptAgent **must execute the tests** and ensure 100% pass rate.
> - If any test fails, ScriptAgent finds the root cause and fixes it. If unfixable, ScriptAgent halts and informs the user.

## Trigger Prompt
```text
Write test {JiraTicket}
```
*(Example: `Write test PROJ-123`)*

---

## End-to-End Workflow

### Step 0: Ensure QA-SDLC Live Dashboard Is Running & Announce Link
1. Check if the local dashboard is already running:
   ```bash
   npm run dashboard:status -- --ticket {JiraTicket}
   ```
2. If `STOPPED`, start `npm run dashboard` as a background daemon (`IsDaemon: true`).
3. Immediately inform the user in chat that the live dashboard is running with the direct verification link:
   > 📊 **QA-SDLC Live Dashboard is running**: http://127.0.0.1:5174/?ticket={JiraTicket} *(open to watch `script-agent` live & verify)*

### Step 1: Fetch Ticket & Filter Sub-Task
1. Call `getAccessibleAtlassianResources` (use cached `cloudId`).
2. Fetch `{JiraTicket}` and its issue links/sub-tasks via `getJiraIssue`.
3. Locate and read the sub-task named exactly **"QA Testing Antigravity"**, extracting the test scenarios table directly from its **`description`** field.
   > [!IMPORTANT]
   > Strictly consider **only** the `"QA Testing Antigravity"` sub-task. Ignore any other QA sub-tasks or manual testing tasks. All test cases to be implemented reside in the **`description`** of this sub-task.
4. If local knowledge exists at `test-plans/{JiraTicket}.md`, cross-reference it for pre-designed test scenarios.

### Step 1.5: First-Round Live Manual Verification (`manual-qa-agent` Sub-agent)
Before querying code or authoring Playwright tests, `script-agent` automatically delegates first-round live verification to its **`manual-qa-agent`** sub-agent (`.agents/agents/manual-qa-agent.md` / `.agents/skills/manual-qa-agent/SKILL.md`):

1. **Check for Existing Report / Explicit Skip**:
   - If the user explicitly requested `--skip-manual`, skip this step and proceed directly to Step 2 (`script-agent` remains 100% capable of operating independently).
   - If `test-plans/{JiraTicket}-manual-report.md` **already exists** with `Overall Verdict: PASS`, reuse that report directly instead of running a duplicate browser session (unless the user asked for a fresh run).
2. **Invoke `manual-qa-agent` Sub-agent**:
   - Call `invoke_subagent` with `TypeName: "manual-qa-agent"`, `Role: "Manual QA Verifier"`, passing `{JiraTicket}`, the acceptance criteria, and the complete `"QA Testing Antigravity"` test scenarios table.
   - `manual-qa-agent` runs live human-like verification of **all** test cases (plus impacted existing flows) against Render staging, cleans up its temporary `ManualQA_*` data, and saves live UI/behavioral ground truth to `test-plans/{JiraTicket}-manual-report.md`.
3. **Fail-Fast Bug Gate (Mandatory)**:
   - If `manual-qa-agent` returns `Verdict: BUG_FOUND` (real application defect on staging) or `Verdict: BLOCKED` (environment outage):
     - **HALT IMMEDIATELY.** Do **NOT** author Playwright specs against broken application behavior.
     - Present `manual-qa-agent`'s Bug Evidence Report (repro steps, expected vs. actual, screenshots) to the user and stop.
4. **Consume Live Ground Truth (When `PASS`)**:
   - Read `test-plans/{JiraTicket}-manual-report.md` and carry its live findings directly into **Step 2.5 (Triage & Segregation)** and **Step 4 (Authoring)**:
     - Use the exact verified routes, visible labels, accessible control names, toast/validation error strings, and timing quirks to avoid selector guesswork and eliminate RCA retries.
     - Use the manual verification results to safely classify already-verified visual/layout/copy/one-time scenarios into **Bucket 4 (`Manual / One-Time Check — Already Verified Live`)** so the Playwright suite stays lean.

### Step 2: Script-Scoped Hybrid RAG Retrieval, Deduplication & Impact Check (`--scope automation`)
Before inspecting raw files, run the Role-Scoped Hybrid RAG Engine with the ticket key and feature keywords:
```bash
npm run rag:query -- --scope automation --ticket {JiraTicket} "<feature keywords>"
```
*(Example: `npm run rag:query -- --scope automation --ticket CTMQ-86 "Orders New Order modal active client listbox"`)*
*(For targeted single-corpus lexical lookups or debugging, `npm run corpus:query -- "<keywords>"` remains available.)*

This automatically fuses **Anchor Exact Matches + BM25F + local `int8` vectors (`bge-small-en-v1.5`) + Partitioned Knowledge Graph + Cross-Encoder Reranking (`ms-marco-MiniLM-L-6-v2`)** across **Corpus 3 (TS Code AST)** and **Corpus 2 (`app_gotchas.md` & `application_knowledge.md`)**, plus ticket-to-spec links.

Evaluate the returned grounded RAG packet:
1. **Calibrated `ABSTAIN` Safety Gate**:
   - If `rag:query` emits `## ABSTAIN - THIS PACKET IS NOT GROUNDED`, **never guess selectors, fixtures, or routes**. Refine query terms once if needed; if still ungrounded (e.g., brand-new module or ambiguous DOM/API contract), invoke read-only **`explorer-agent`** (`.agents/skills/explorer-agent/SKILL.md`) to capture `Verified:` ground truth into `context_docs/explorations/` and re-index Corpus 2, and/or rely strictly on `test-plans/{JiraTicket}-manual-report.md` from `manual-qa-agent`.
2. **Existing Test Scenarios & Semantic Duplicate Alerts (`cosine >= 0.85`)**:
   - Review every existing test scenario and **`🚨 POTENTIAL SEMANTIC DUPLICATES`** alert returned by `rag:query`.
   - Compare each Jira test case from `plan-agent` against the existing suite.
   - If a scenario (e.g., duplicate email checks, required field validations, unauthenticated redirect, responsive layout, page reload, modal cancel/close, or an existing CRUD happy path) is already automated by previous tickets, **do NOT write a duplicate test**. Either mark it **`Skip — Already Automated`** (citing the exact existing spec & test title) or augment an existing test only if genuinely new assertions are required.
3. **Page Objects, Fixtures, Gotchas & Graph-Linked Affected Specs**:
   - Inspect matched Page Object classes, properties, methods (`[Lstart-end]`), fixtures, `test-data/` exports, attached `app_gotchas.md` entries, and `🕸️ GRAPH-LINKED AFFECTED SPECS`.
   - When modifying shared Page Objects, fixtures, or utilities, run `npm run graph:affected -- <changed files>` to identify all impacted regression specs.
   - **Strict Surgical Read Rule (No Full-File Reads)**:
     - **Never** call `read_file` without `StartLine` and `EndLine` (`#L1-end`) on Page Objects, Specs, `customFixtures.ts`, or `test-data/` files returned by `rag:query` / `corpus:query`.
     - Use the complete property list, method signatures, and `[Lstart-end]` line ranges emitted directly.
     - When you need to inspect a specific method or read the bottom of a Page Object / Test Data file to prepare an `edit_file` target, **always pass a narrow `StartLine` and `EndLine` window** (e.g., 15–25 lines such as `StartLine: 275, EndLine: 293`).

### Step 2.5: Mandatory Automation Triage, Segregation & Consolidation Plan (BEFORE Writing Any Code)

> [!IMPORTANT]
> **`plan-agent` designs comprehensive QA coverage — `script-agent` decides what is worth automating.**
> `plan-agent` intentionally includes manual checks, visual/UI checks, repeated checks, and regression checks for QA completeness. `script-agent` must **NEVER** blindly automate every test case listed by `plan-agent` 1-to-1.

Before writing a single line of Page Object or Spec code, `script-agent` **must segregate every Jira test case** into one of 4 buckets and formulate a lean **Automation Scope Decision**:

| Bucket | Decision Rule | Action |
| :--- | :--- | :--- |
| **1. Automate (Standalone Test)** | Net-new, high-risk E2E / functional / API / business-rule flow directly required by the ticket's acceptance criteria and NOT covered anywhere else. | Author a clean, focused `test(...)` block. |
| **2. Bundle or Parameterize (Loop)** | • **UI / Label / Visibility Checks**: Multiple label, heading, button, column, placeholder, asterisk, or default-state visibility checks.<br>• **Same-Flow Parameter Variations**: Multiple negative, required-field, boundary, filter, status, or role test cases that execute the **same user flow with different input parameters**. | **NEVER** write a separate `test(...)` for each label, visibility check, or parameter variant.<br>• Bundle all related UI/label/visibility assertions into **one single UI/layout verification test** (or embed them directly into the main functional flow where the page is already loaded).<br>• Consolidate same-flow variations into **one data-driven `for (const scenario of ...)` loop** backed by a typed array in `test-data/`. |
| **3. Skip — Already Automated (Duplicate)** | Scenario is already covered by an existing spec returned by `corpus:query`. | **Do NOT duplicate.** Record the existing spec file & test name in the triage summary. Augment the existing test only if the ticket adds a genuinely new assertion. |
| **4. Skip — Manual / One-Time Check** | Low-ROI or non-automatable checks: visual/aesthetic polish, one-off responsiveness/viewport sanity, static copy nuances, hardware/SMS/OTP/CAPTCHA, or exploratory edge checks that do not justify permanent CI maintenance. | **Do NOT automate in Playwright.** Mark as `Manual / One-Time Verification` in the triage table and `test-plans/{JiraTicket}.md`. |

#### Mandatory Pre-Coding Decision Check:
1. **Emit a concise Triage Summary in chat** (before Step 4) showing:
   - Total `plan-agent` test cases reviewed (e.g., `14 TCs`)
   - Segregated counts: `X` Standalone + `Y` Bundled/Loop (combining `Z` TCs) + `D` Skipped (Duplicate) + `M` Manual/One-Time
   - **Final Automation Conclusion**: Explicitly state the lean automated test count (e.g., *"4 consolidated Playwright tests are sufficient to cover all new business risk for {JiraTicket}"*) and which TCs are bundled into loops.
2. **Hard Anti-Bloat Guardrails**:
   - **Zero Single-Visibility Tests**: Never author a standalone `test(...)` whose sole purpose is checking that one label, one button, or one field is visible. Always bundle related visibility/label checks together.
   - **Zero Copy-Paste Parameter Tests**: Whenever 2+ test cases share the same action sequence and differ only by input data or expected message/status, they **must** be planned as a single parameterized loop (`for (const item of featureData.cases)`) rather than separate `test(...)` blocks.

### Step 2.6: Practical QA Test Data & Prerequisite Plan (Reuse Defaults vs. Create Fresh)

> [!IMPORTANT]
> **Apply Senior QA Tester Judgment Before Writing Any Setup Code (`context_docs/test_data_strategy.md` + `test-data/defaultEntities.ts`)**:
> Never create throwaway Certifications, Specialties, Status Options, Shifts, or Order Types just to test a downstream flow (Temp, Client, Order, Long-Term Order). Always apply the 3-tier entity lifecycle policy:

1. **Classify Every Prerequisite Entity Into 3 Tiers**:
   - **Tier 1 — Canonical Reference / Master Lookups (REUSE by default)**:
     - Reuse the approved defaults from `test-data/defaultEntities.ts` via `apiSeeder` resolvers:
       - **Certification**: `RN` (`Active`)
       - **Specialty**: `ER` (`Active`, mapped to `RN`)
       - **Temp & Client Status**: `Active`
       - **Shift**: `8D` (`07:00`–`15:00`, `isDefault`)
       - **Order Types**: `Per Diem` (`PerDiem`, `isDefault`) and `Travel` (`LongTerm`, `isDefault`)
     - Create an isolated throwaway lookup **ONLY** when the test specifically tests that master lookup's CRUD, Inactive/Hidden exclusion, custom cert↔specialty mapping, or `409 Conflict` protected-delete behavior.
   - **Tier 2 — Transactional Entities (CREATE FRESH per test)**:
     - Always create fresh `Temp`, `Client`, `Order`, `LongTermOrder`, and `User` records per test via `apiSeeder` (built on top of Tier 1 canonical defaults) + LIFO `cleanup` so parallel workers never collide.
   - **Tier 3 — Protected System Baselines (STRICT DO-NOT-DELETE / DO-NOT-EDIT)**:
     - **NEVER edit, deactivate, hide, rename, or delete** `RN` (`#1`), `ER` (`#1`), `8D` (`#1`), `Per Diem` (`#1`), `Travel` (`#2`), `Active` (`#1`/`#3`), `Inactive` (`#2`/`#4`), or the Admin login user in any test. These values are always usable shared baselines — `TestCleanup` also enforces a runtime block against deleting their IDs/names. Any edit/deactivate/delete test on Admin Masters must create its own uniquely tagged throwaway lookup first and delete **only** that throwaway lookup.
   - **No Saved/Voided Orders Left Linked to Throwaway Lookups**:
     - Because `DELETE /api/orders/:id` and `DELETE /api/long-term-orders/:id` do not exist yet and `Voided` orders reject `PUT` edits (`400`), **never void an Order/Long-Term Order while linked to a throwaway lookup**, and whenever an editable Order/Long-Term Order is persisted with a throwaway lookup (e.g., alternate Order Type or Certification), register `cleanup.registerPreTeardown(...)` to reassign it back to canonical defaults (`RN`, `ER`, `8D`, `Per Diem`/`Travel`) before `cleanup` runs `DELETE`.
2. **Emit a Concise Data Strategy Table (Alongside the Step 2.5 Triage Summary)**:
   - List each required entity, its Tier/Strategy (`Reuse Default`, `Create Fresh (API)`, or `Create Fresh (UI)`), and its exact source (`defaultEntities` / `apiSeeder.seedOrderPrerequisites()` / UI form).
3. **New / Unknown Entity Resolution Protocol (Self-Resolve First → Else Ask User)**:
   - If the ticket introduces or requires a prerequisite entity **not yet in `test-data/defaultEntities.ts`**:
     1. **Try to Self-Resolve First**: Check `context_docs/application_knowledge.md`, `test-plans/{JiraTicket}-manual-report.md`, and live staging API/UI.
        - If there is an explicit system default (`isDefault: true`), a single obvious active baseline row, or it is unambiguously a Tier 2 transactional record that must be isolated per test → resolve it automatically, state your decision in the Data Strategy Table, and (if Tier 1) add it to `test-data/defaultEntities.ts` & `context_docs/test_data_strategy.md`.
     2. **Ask the User If Ambiguous or Missing**: If staging shows multiple non-default active options, zero active rows, or it is unclear whether the entity should be reused as a shared default vs. created fresh per test → **pause and ask the user directly** (applies in both standalone `Write test {Ticket}` and `qa-orchestrator-agent` `Implement Test {Ticket}`), listing observed options and your recommendation.
     3. **Persist Once Confirmed**: Save the confirmed choice into `test-data/defaultEntities.ts` and `context_docs/test_data_strategy.md`, then run `npm run index:sync` so all future runs remember it automatically.

### Step 3: Analyze Repository Patterns, Gotchas & Plan Reusability
Before writing any code:
1. **Check Gotchas Memory (`context_docs/app_gotchas.md`)**:
   - Review known DOM quirks, timing workarounds, modal transition gotchas, and selector strategies previously recorded across tickets.
2. **Check `pages/` & `BasePage.ts` for Existing Locators & Methods**:
   - Extend existing Page Objects identified in Step 2 with any newly required locators and action methods.
   - If no Page Object exists: Create `pages/{Feature}Page.ts` extending `BasePage` (or a relevant shared base class).
   - **Reuse BasePage Capabilities**: Inherit generic actions (`setViewport`, `pressTab`, `isFieldInvalid`, `isFieldValid`, `getValidationMessage`) from `BasePage` rather than redefining them per page.
   - **Extract Shared Form/Layout Components**: When multiple pages share identical elements (e.g. Add Temp vs Temp Detail, or global navigation), inherit from a shared base page (e.g., `BaseTempFormPage`) or reference shared components instead of duplicating identical locators.
3. **Check `fixtures/customFixtures.ts`**:
   - Register any new Page Object so it is injected via fixtures.
   - Ensure authentication/login is handled via fixture setup (no repetitive login steps in individual specs).
4. **Check `utils/`**: Reuse existing helper functions (date helpers, random generators, string sanitizers) rather than reinventing them.
5. **Check `test-data/`**: Check existing files in `test-data/` for shared payload types (e.g., `TempPayload`), URLs, viewports, and data generators to avoid duplicate interfaces and constants.
6. **Check `scratch/` for Existing Probes**:
   - Check if an exploratory probe script already exists for this page/component (e.g. `scratch/probe-status-options.ts`, `scratch/probe-temp-validations.ts`).
   - Run or adapt the existing probe to quickly verify live DOM states or inspect selectors before authoring tests.

#### Scratch & Probe Workbench (`scratch/`)
- `scratch/` is the dedicated **diagnostic laboratory and live element workbench**:
  - Used for fast, isolated execution: inspecting accessibility trees (`page.accessibility.snapshot()`), Shadow DOM, iframe structures, dialog timing, or API responses without running the full test runner.
  - Existing probe scripts in `scratch/` are reusable assets across tickets.
  - **Rule**: Production specs must never import from `scratch/`. All verified locators and flows must be ported into their proper Page Objects (`pages/`).
  - **Knowledge Extraction**: When a probe uncovers an application quirk or timing requirement, distill that finding into `context_docs/app_gotchas.md`.

### Step 4: Write Automation Code (Strict Layered Hierarchy)

The architecture strictly follows:
$$\text{Spec} \longrightarrow \text{Pages} \longrightarrow \text{Utils} \longrightarrow \text{Test Data}$$

#### Golden Rules:
1. **Fixtures Handle Login, Hybrid API Seeding & Selective Cleanup**:
   - Tests must leverage authenticated fixtures so the spec begins directly on the feature page under test.
   - **Hybrid API Seeding (`apiSeeder` Fixture — Strictly API-Only + Canonical Defaults)**: For fast prerequisite setup (`Client`, `Temp`, `User`, `Order`, `LongTermOrder`), inject `apiSeeder` from `fixtures/customFixtures.ts` (`api/ApiSeeder.ts`) instead of creating prerequisite records through slow UI forms. `apiSeeder` automatically reuses Tier 1 canonical defaults from `test-data/defaultEntities.ts` (`RN`, `ER`, `Active`, `8D`, `Per Diem`, `Travel`) without creating disposable lookup rows. Only call `seedCertification` / `seedSpecialty` / `seedShift` / `seedOrderType` / `seedStatusOption` when the test explicitly tests that lookup's CRUD, Inactive filtering, mapping, or protected-delete rules. Every entity newly seeded via `apiSeeder` is automatically registered with `cleanup` for LIFO API-only teardown.
   - **Mandatory Opt-In Cleanup (`cleanup` Fixture — Strictly API-Only)**: Every test that creates standalone/deletable records (`Temp`, `Client`, `User`, `Certification`, `Specialty`, `Shift`, `OrderType`, `StatusOption`) **must** inject `cleanup` from `fixtures/customFixtures.ts` (`utils/testCleanup.ts`) and register created entities so DB counts stay clean:
     - For API-seeded or intercepted IDs: call `cleanup.trackTemp(id)`, `cleanup.trackClient(id)`, `cleanup.trackUser(id)`, `cleanup.trackCertification(id)`, `cleanup.trackSpecialty(id)`, `cleanup.trackShift(id)`, `cleanup.trackOrderType(id)`, or `cleanup.trackStatusOption(id)`.
     - For UI-created records (e.g., modal/form saves): call `cleanup.trackCreated('certification')` or `cleanup.trackCreated('certification', 'specialty')` at the top of the test.
     - Teardown automatically deletes tracked records in **reverse dependency order (LIFO)** **exclusively via official REST `DELETE /api/.../:id` endpoints** on both passed and failed tests. Never fall back to direct DB `DELETE` SQL; if an entity's `DELETE` API endpoint is not yet implemented (`405`), `TestCleanup` skips it cleanly. Never use blind global auto-delete; for tests verifying protected-delete dependency guards (records linked to Orders, Long-Term Orders, or Temps), only track records safe to delete (or track child + parent so LIFO deletes the child first).
2. **Spec Cleanliness & Consolidation**:
   - Spec must **never** contain inline element locators (`page.locator()`), raw clicks, or raw fills.
   - Spec must **never** declare helper functions or action methods.
   - Spec calls readable Page Object methods, passes test data, and performs explicit assertions (`expect(...)`).
   - Combine related UI/field display checks into a single test and use loops over `test-data/` arrays for repetitive per-field validations instead of separate `test(...)` blocks per field.
   - Every test step must read like self-documenting business flow.
3. **Pages**:
   - Centralize all locators in the constructor.
   - Methods perform discrete actions or return locators/states for assertions.
   - Call `utils` when data formatting or helper computations are needed (optional).
4. **Test Data**:
   - Zero hardcoded strings or credentials in specs. Import from `test-data/{feature}Data.ts`.
5. **No Overengineering**:
   - Avoid complex abstractions, reflection, or unnecessary wrapper patterns. Keep Playwright idiomatic, clean, and direct.

---

### Step 5: Execute Tests, Root Cause Analysis & Auto-Fix Loop
Once the test spec, page objects, fixtures, and test data are written:

1. **Execute Completed Tests & Affected Regression Suite**:
   - Run the newly authored or modified test spec AND all graph-linked affected specs (`npm run graph:affected -- <changed files>`):
     ```bash
     npx playwright test tests/{module}/{feature}.spec.ts <affected-regression-specs>
     ```
2. **Verify All Executed Tests Pass (100%)**:
   - Confirm **every** test in both the current ticket's spec and all affected regression specs passes completely.
3. **Mandatory Suite-Wide RCA, Phase 8 Self-Heal Governor & Auto-Fix (Never Skip on Any Failure)**:
   - If **any** test fails — whether in the **current ticket's spec** OR in **any affected/regression spec** — emit `VERIFY:rca-heal --status in_progress` and perform live **Root Cause Analysis (RCA)**:
     - Run `npm run triage:analyze` (Phase 8.1 headless classifier) and `npm run triage:governor` (budget check: `maxHealsPerRun: 3`, `maxHealMsPerRun: 300000`, `noProgressLimit: 2`).
     - Check `reports/triage-report.md`, error logs, stack traces, and run a live DOM/API probe if needed to distinguish **Automation / Test Suite Issue** (stale locator, evolved UI from newer deployed tickets, parallel-worker DB/count race, timing/hydration, fixture state, test data) from a **Real Application Bug**.
     - **Never weaken assertions** (e.g. replacing strict checks with loose assertions just to pass) and **never** emit `rca-heal: skipped` or proceed to PR / Jira closure while any executed suite test is failing.
     - If **Automation / Test Suite Issue**: fix the root cause in the Page Object, spec, fixture, or test data, run `npm run triage:check-diff` mechanically to verify zero assertion weakening, re-run the **full** ticket + affected regression suite until **100% pass**, and emit `VERIFY:rca-heal --status repaired`.
4. **Escalate Real Application Bugs / Unfixable Failures**:
   - If RCA proves the failure is a **real application defect/bug**, unavailable backend/environment, missing authentication/permission, or broken third-party dependency:
     - **Immediately stop (`VERIFY:rca-heal --status failed`) and inform the user directly** before proceeding further.
     - Provide a clear failure breakdown:
       - Ticket & Failing Scenario ID / Name
       - Error message and failure point
       - Root cause analysis explaining why it cannot be fixed automatically
       - Recommended action or defect report details for development team.

---

### Step 6: Knowledge Store Synchronization & Continuous Learning
Only after tests pass successfully (or after explicit user resolution):
1. **Update Local Knowledge (`test-plans/{JiraTicket}.md`)**:
   - Update every scenario with its exact triage disposition:
     - `Automated (Standalone)` — with link to `tests/{feature}.spec.ts`
     - `Automated (Bundled / Loop)` — noting which consolidated test block covers it
     - `Skipped (Already Automated)` — citing the existing spec & test name that already covers it
     - `Manual / One-Time Check` — explaining why it was excluded from permanent regression automation
   - List newly added/updated Page Objects and fixtures.
2. **Update Gotchas, Timing Memory & Test Data Defaults (`context_docs/app_gotchas.md`, `context_docs/test_data_strategy.md`, `test-data/defaultEntities.ts`)**:
   - If this ticket's test authoring or RCA uncovered a new UI quirk, tricky locator, modal animation workaround, or auth handling pattern, append it to `context_docs/app_gotchas.md`.
   - If a new Tier 1 canonical lookup default was resolved or confirmed by the user during Step 2.6, verify it is recorded in both `test-data/defaultEntities.ts` and `context_docs/test_data_strategy.md`.
   - Reference any diagnostic probe script created in `scratch/`.
3. **Update Jira Sub-task ("QA Testing Antigravity")**:
   - Add a comment or update description with the **Automation Triage & Execution Summary**:
     - Total Jira TCs reviewed vs. lean Playwright tests authored (with breakdown of Bundled/Loop, Skipped Duplicates, and Manual/One-Time).
     - Spec file path, test execution pass status, and PR/branch reference.
4. **Auto-Update Tag Matrix, 3-Corpus Index, Local `int8` Vectors, Knowledge Graph & Fail-Closed Gate + Eval**:
   - Ensure every new/updated spec carries `{ tag: ['@regression', '@{JiraTicket}', '@module:<domain>'] }` and run:
     ```bash
     npm run tags:sync && npm run tags:audit && npm run index:sync
     ```
   - Run the full Phase 7/8/9/10 mechanical verification gate before concluding or raising a PR:
     ```bash
     npm run ctx:gate -- --with-eval && npm run triage:check-diff && npm run bandit:summary && npm run ci:select -- --mode "PR Impact (RAG Git-Diff + @smoke)" --shards 4 --base origin/main --out /tmp/ci-shard-plan-preview.json
     ```
   - Emit `VERIFY:corpus-sync` (`passed`) and `VERIFY:ctx-gate` (`passed`) telemetry.

---

## Standard Code Examples

### 1. Spec (`tests/{module}/{feature}.spec.ts`, e.g. `tests/users/profile.spec.ts`)
> Always place new specs inside the matching domain folder under `tests/` (`auth`, `temps`, `clients`, `orders`, `long-term-orders`, `reports`, `users`, `certifications`, `admin`, `common`) — never directly in `tests/` root.
```typescript
import { test, expect } from '../../fixtures/customFixtures';
import { profileData } from '../../test-data/profileData';

test.describe('User Profile - PROJ-123', () => {
  // Login is handled automatically by the fixture

  test('TC01 - Verify required form fields and default display state', async ({ profilePage }) => {
    await profilePage.gotoProfile();
    // Consolidate related field visibility & label checks in one loop instead of 1 test per field
    for (const label of profileData.expectedFieldLabels) {
      await expect(profilePage.getFieldLabel(label)).toBeVisible();
    }
  });

  test('TC02 - Create/update record and auto-clean standalone test data', async ({ profilePage, cleanup }) => {
    cleanup.trackCreated('certification'); // Opt-in selective cleanup for UI-created records
    await profilePage.gotoProfile();
    await profilePage.updateName(profileData.validUser.firstName, profileData.validUser.lastName);

    await expect(profilePage.successBanner).toBeVisible();
    await expect(profilePage.nameDisplay).toHaveText(profileData.validUser.fullName);
  });

  test('TC03 - Enforce validation errors across invalid inputs (loop-driven)', async ({ profilePage }) => {
    await profilePage.gotoProfile();
    for (const invalidCase of profileData.invalidInputs) {
      await profilePage.updateName(invalidCase.firstName, invalidCase.lastName);
      await expect(profilePage.errorMessage).toHaveText(invalidCase.expectedError);
    }
  });
});
```

### 2. Page Object (`pages/ProfilePage.ts`)
```typescript
import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';

export class ProfilePage extends BasePage {
  readonly firstNameInput: Locator;
  readonly lastNameInput: Locator;
  readonly saveButton: Locator;
  readonly successBanner: Locator;
  readonly errorMessage: Locator;
  readonly nameDisplay: Locator;

  constructor(page: Page) {
    super(page);
    this.firstNameInput = page.getByLabel('First Name');
    this.lastNameInput = page.getByLabel('Last Name');
    this.saveButton = page.getByRole('button', { name: 'Save Changes' });
    this.successBanner = page.getByRole('alert');
    this.errorMessage = page.locator('.field-error');
    this.nameDisplay = page.locator('#profile-display-name');
  }

  async gotoProfile(): Promise<void> {
    await this.navigate('/profile');
  }

  async updateName(firstName: string, lastName: string): Promise<void> {
    await this.firstNameInput.fill(firstName);
    await this.lastNameInput.fill(lastName);
    await this.saveButton.click();
  }

  async clearName(): Promise<void> {
    await this.firstNameInput.clear();
    await this.lastNameInput.clear();
  }

  async saveProfile(): Promise<void> {
    await this.saveButton.click();
  }
}
```

### 3. Test Data (`test-data/profileData.ts`)
```typescript
export const profileData = {
  validUser: {
    firstName: 'Antigravity',
    lastName: 'Tester',
    fullName: 'Antigravity Tester',
  },
  validationMessages: {
    nameRequired: 'Name field cannot be left blank.',
  },
};
```

---

## Live Dashboard Telemetry Hooks (`http://127.0.0.1:5174`)
During `Write test {JiraTicket}`, emit stage events via `npm run telemetry:emit` so the **QA-SDLC Live Dashboard** updates in real time:
1. **After Step 2 (`rag:query --scope automation`)**:
   ```bash
   npm run telemetry:emit -- --ticket {JiraTicket} --agent script-agent --stage BUILD --step corpus-query --status passed --reused <count> --message "Queried Script-Scoped Hybrid RAG (--scope automation) and checked deduplication & affected specs"
   ```
2. **After Step 4 (`code-author`)**:
   ```bash
   npm run telemetry:emit -- --ticket {JiraTicket} --agent script-agent --stage BUILD --step code-author --status passed --artifact "tests/<spec>.spec.ts" --message "Authored Page Objects and Playwright spec"
   ```
3. **During Step 5 (`VERIFY` & RCA)**:
   - `utils/telemetryReporter.ts` automatically streams `playwright-run` telemetry when `npx playwright test` executes.
   - If 100% of tests pass on the first run, emit `rca-heal` as `skipped`:
     ```bash
     npm run telemetry:emit -- --ticket {JiraTicket} --agent script-agent --stage VERIFY --step rca-heal --status skipped --reason "Skipped: 100% first-run pass rate"
     ```
   - If an RCA loop occurs and repairs a test, emit `rca-heal` as `repaired`:
     ```bash
     npm run telemetry:emit -- --ticket {JiraTicket} --agent script-agent --stage VERIFY --step rca-heal --status repaired --rcaAttempt 1 --message "Diagnosed and fixed failure via probe"
     ```
4. **After 3-Corpus + Graph Sync (`index:sync`)**:
   ```bash
   npm run telemetry:emit -- --ticket {JiraTicket} --agent script-agent --stage VERIFY --step corpus-sync --status passed --artifact ".context/code-corpus.json" --message "Synchronized 3-corpus BM25F, int8 vectors, Knowledge Graph, and app_gotchas.md"
   ```
