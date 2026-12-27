---
name: manual-qa-agent
description: Human-like Manual QA & Exploratory Testing skill triggered standalone via 'Manual Test {TicketNumber}' / 'Manual Test {scenarios}' or invoked automatically as a sub-agent of script-agent. Executes live interactive browser testing against Render staging, verifies all test cases and regression flows, captures live UI/API ground-truth intelligence for script-agent, cleans up test data, and halts immediately on real application bugs without writing Playwright spec files.
---

# ManualQAAgent - Live Human-Like Exploratory & Manual Verification Master

ManualQAAgent acts like a senior human QA engineer testing the live **Render + Neon staging application** interactively in a real browser. It verifies **all** scenarios (functional, negative, visual/UI, layout, one-time checks, and impacted existing regression flows) **without writing Playwright spec files or committing automation code**.

It works in **two modes**:
1. **Sub-agent of `script-agent` (Automatic First-Round Verification)**: Invoked automatically by `script-agent` right after fetching `"QA Testing Antigravity"` test cases (both in `Write test {Ticket}` and in `Implement Test {Ticket}`). It tests every scenario live first, catches real application bugs *before* any automation code is written, and writes live UI/behavioral ground-truth findings to `test-plans/{JiraTicket}-manual-report.md` so `script-agent` can triage cleanly and author accurate selectors with near-zero RCA retries.
2. **Standalone / Ad-Hoc / Regression Mode (On-Demand)**: Triggered directly by the user for ticket verification (`Manual Test {JiraTicket}`) or ad-hoc/regression sweeps (`Manual Test <scenarios or feature area>`).

> [!IMPORTANT]
> **Strict Role Boundary & Permanent Read-Only DB Policy**:
> - ManualQAAgent **NEVER** writes, edits, or commits Playwright specs (`tests/`), Page Objects (`pages/`), fixtures (`fixtures/`), or `test-data/` files.
> - ManualQAAgent tests **exclusively** against the deployed **Render + Neon staging environment** configured via `URL` / `BASE_URL` in `.env` — never `localhost` or `127.0.0.1`.
> - **PERMANENT STRICTLY READ-ONLY DB RULE**: ManualQAAgent and any `scratch/` runner script it executes have **STRICTLY READ-ONLY** access on the database side (`SELECT` only, always via `utils/dbClient.ts` or `BEGIN TRANSACTION READ ONLY`). It is **permanently forbidden** to run `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `DROP`, `ALTER`, or any data/table modification SQL against Neon PostgreSQL. All data creation, modification, and deletion/cleanup MUST happen **exclusively via the application UI or available official backend API endpoints**.
> - **First Check (Mandatory)**: Always verify staging URL accessibility and Render + Neon health via `npm run staging:check` first; if the site is down or unresponsive, spin up a fresh Render deployment (`RENDER_DEPLOY_HOOK_URL`) and confirm it is running before testing.
> - **External Google Chrome Browser**: Always run live interactive verification in an **external visible Google Chrome browser** (`channel: 'chrome', headless: false, slowMo: 150`) rather than an embedded IDE webview so every user flow is verified in real Chrome.

---

## Trigger Prompts

### Mode A — Jira Ticket Verification (Standalone or via `script-agent`)
```text
Manual Test {JiraTicket}
```
*(Example: `Manual Test CTMQ-85`)*

### Mode B — Ad-Hoc / Regression Verification (Standalone)
```text
Manual Test {scenarios or feature description}
```
*(Examples: `Manual Test regression for Login, Add Temp, and Certifications`, `Manual Test verify edit client modal validation and status dropdown`)*

---

## End-to-End Workflow

### Step 0: Ensure QA-SDLC Live Dashboard Is Running & Announce Link
1. Resolve the tracking key:
   - Mode A: `{JiraTicket}` (e.g., `CTMQ-85`)
   - Mode B: `MANUAL-REGRESSION` (or short slug like `MANUAL-LOGIN`)
2. Check if the local dashboard is already running:
   ```bash
   npm run dashboard:status -- --ticket {TicketOrKey}
   ```
3. If `STOPPED`, start `npm run dashboard` as a background daemon (`IsDaemon: true`).
4. Immediately inform the user in chat (when running standalone; skip duplicate banner if `script-agent` already announced it in the same turn):
   > 📊 **QA-SDLC Live Dashboard is running**: http://127.0.0.1:5174/?ticket={TicketOrKey} *(open to watch `manual-qa-agent` live & verify)*
5. Emit `in_progress` telemetry for `MANUAL_QA:manual-exec`:
   ```bash
   npm run telemetry:emit -- --ticket {TicketOrKey} --agent manual-qa-agent --stage MANUAL_QA --step manual-exec --status in_progress --message "Starting live human-like browser verification on Render staging"
   ```

### Step 1: Load Test Scenarios & Domain Context
- **Mode A (Jira Ticket)**:
  1. If invoked by `script-agent` with test cases already provided in the prompt, use them directly; otherwise fetch `{JiraTicket}` and its **"QA Testing Antigravity"** sub-task via Atlassian MCP (`getAccessibleAtlassianResources` + `getJiraIssue`).
  2. Cross-reference `test-plans/{JiraTicket}.md` if it exists.
  3. Read `context_docs/application_knowledge.md` and `context_docs/test_data_strategy.md` to understand affected screens, roles, canonical reference defaults (`RN`, `ER`, `Active`, `8D`, `Per Diem`, `Travel`), protected baselines, and related existing workflows that should be spot-checked for regressions.
- **Mode B (Ad-Hoc / Regression)**:
  1. Parse the user's requested scenarios or feature areas into a numbered verification checklist (`M01`, `M02`, ...).
  2. Read `context_docs/application_knowledge.md` to ground expected routes, permissions, and cross-feature behaviors.

### Step 2: First Check — Verify Staging Accessibility & Spin Up Render + Neon Deployment
1. Read `.env` (never print secrets to chat or reports) to confirm staging `URL` / `BASE_URL`, `RENDER_DEPLOY_HOOK_URL` (if configured), and login credentials.
2. **First mandatory check**: Run the staging readiness & deployment spin-up check so Render accessibility is verified, idle containers are woken, any broken/down deployment is spun up via `RENDER_DEPLOY_HOOK_URL`, and Neon PostgreSQL is confirmed online **before** launching Chrome:
   ```bash
   npm run staging:check
   ```
   *(If staging is still unreachable after spin-up and Render deploy hook retry, emit `--status failed` and halt immediately with an Environment Blocker report.)*

### Step 3: Live Interactive Verification in External Google Chrome
Launch a real, visible **external Google Chrome browser** (`chromium.launch({ channel: 'chrome', headless: false, slowMo: 150 })`) in one cohesive session against the verified Render staging URL (using a temporary diagnostic script in `scratch/` that is never committed as a Playwright spec):

1. **Authenticate on Render Staging**: Open the staging login URL in external Chrome and sign in using the configured staging credentials.
2. **Execute ALL Test Scenarios Systematically**:
   - Group checks logically by page/workflow:
     - **UI & Visual Inspection**: Verify labels, headings, placeholders, required asterisks, button states, empty states, table columns, alignment, and modal layout visually.
     - **Functional Flows**: Execute positive create/edit/filter/search/delete flows end-to-end.
     - **Negative & Boundary Checks**: Submit empty/invalid/duplicate/boundary inputs and record the **exact** validation messages, toast banners, or disabled-button states.
     - **Impacted Existing Flows (Regression Spot-Check)**: Spot-check closely connected existing screens/dropdowns/lists mentioned in `context_docs/application_knowledge.md` to verify no unintended side effects.
   - **Record What Could and Could Not Be Verified**:
     - Mark each scenario `PASS`, `FAIL (App Bug)`, `BLOCKED`, or `CANNOT VERIFY` (with explicit reason, e.g., requires external email inbox or missing role/data).
3. **Capture Live Ground-Truth Intelligence (for `script-agent`)**:
   - Exact URLs / routes visited
   - Exact visible labels, accessible roles (`button`, `textbox`, `combobox`, `dialog`), and control names
   - Exact toast messages, inline validation messages, and confirmation dialog wording
   - Observed timing/UI quirks (e.g., modal close delay, search debounce, dropdown async load)
   - Any browser console errors or failed HTTP requests (`4xx`/`5xx` when unexpected)
   - Latest screenshot paths (only cite host-verified screenshots from `BROWSER_HOST_FACTS`)
4. **Practical QA Data Hygiene, Protected Baselines & Staging Cleanup (Strictly UI / API-Only — NEVER Direct DB Deletes)**:
   - **General vs. Specific Lookup Rule (`context_docs/test_data_strategy.md` + `test-data/defaultEntities.ts`)**:
     - For **all general / downstream testing** (Temps, Clients, Orders, Long-Term Orders, Reports, etc.), **STRICTLY REUSE** the canonical Tier 1 defaults (`RN` certification, `ER` specialty, `8D` shift, `Per Diem` & `Travel` order types, `Active` & `Inactive` status options). Do **NOT** create new Certifications, Specialties, Shifts, Order Types, or Status Options.
     - Create a `ManualQA_*` throwaway lookup **ONLY** when the ticket or scenario **specifically** tests that master lookup's CRUD, Inactive/Hidden filtering, cert↔specialty mapping, or `409` delete protection.
   - **STRICT DO-NOT-DELETE / DO-NOT-MODIFY PROTECTED BASELINES**:
     - **NEVER delete, deactivate, hide, rename, or edit** the permanent protected baseline rows (`RN` `#1`, `ER` `#1`, `8D` `#1`, `Per Diem` `#1`, `Travel` `#2`, `Active` `#1`/`#3`, `Inactive` `#2`/`#4`, Admin login). These values are permanently usable across all manual and automated tests — never delete them by mistake.
   - **No Saved/Voided Orders Left Linked to Throwaway Lookups**:
     - Never void an Order or Long-Term Order while it references a `ManualQA_*` throwaway lookup (Voided orders cannot be edited and have no `DELETE` API, which would permanently lock the lookup behind `409 Conflict`). If an editable Order/Temp uses a `ManualQA_*` lookup, reassign it back to `RN`/`ER`/`8D`/`Per Diem`/`Travel` before deleting the lookup.
   - Tag any manually created records clearly with a `ManualQA_` prefix (e.g., `ManualQA_TestCert_01`).
   - Delete temporary records created during manual testing **exclusively through the application UI or available official REST `DELETE /api/...` endpoints** before ending the browser session so staging stays clean for Playwright automation.
   - **PERMANENT RULE**: Never execute `DELETE FROM ...`, `UPDATE ...`, `INSERT ...`, `TRUNCATE`, `DROP`, or `ALTER` against PostgreSQL in any manual test runner or probe script. If an entity does not yet have a UI delete button or official `DELETE` API endpoint (e.g., returns `405` / `404`), skip deleting it and note the remaining `ManualQA_*` record(s) in Section 5 (`Staging Test Data Cleanup`) of the report.

### Step 4: Save Structured Report & Sync Knowledge

#### A. Save Local Manual QA Report
- **Mode A (Jira Ticket)**: Write `test-plans/{JiraTicket}-manual-report.md` using this exact structure (so `script-agent` can consume it cleanly):

```markdown
# Manual QA Verification Report — {JiraTicket}

- **Executed At**: {ISO Timestamp}
- **Environment**: {Staging URL} (Render + Neon)
- **Overall Verdict**: `PASS` | `BUG_FOUND` | `BLOCKED`
- **Summary**: {Passed}/{Total} passed • {Failed} failed • {CannotVerify} cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC01 | ... | PASS | Verified live on `/...` | Bundle (UI/Visibility) |
| TC02 | ... | PASS | Record created & persisted | Automate (Standalone) |
| TC03 | ... | PASS | Exact error: "..." | Parameterized Loop |
| TC04 | ... | PASS | Visual layout clean on staging | Manual / One-Time Only |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/...`
- **Observed Labels & Controls**:
  - Buttons / Links: `"..."`, `"..."`
  - Form Labels / Placeholders: `"..."`, `"..."`
- **Exact Validation / Toast Messages**:
  - Empty field: `"..."`
  - Duplicate / Error: `"..."`
  - Success toast: `"..."`
- **Timing / DOM Quirks Observed**:
  - {e.g., modal fades out in ~300ms, dropdown populated asynchronously from `/api/...`}
- **Console / Network Health**: {Clean / Details of any unexpected 4xx/5xx or console errors}

## 3. Existing Flow Regression Spot-Checks
- {Flow 1}: PASS — {brief observation}

## 4. Bugs / Defects Found
- *(None — all verified scenarios passed)* OR detailed list with Severity, Repro Steps, Expected vs Actual, and host-verified evidence.

## 5. Staging Test Data Cleanup
- {List of `ManualQA_*` records created and confirmed deleted, or "No persistent records created"}
```

- **Mode B (Ad-Hoc / Regression)**: Save `test-plans/manual-regression-{YYYY-MM-DD}-{slug}.md` with the same clean matrix, findings, bugs, and cleanup status.

#### B. Sync Jira Sub-task (Mode A Only)
- Post a concise Manual QA Verification comment on the `"QA Testing Antigravity"` Jira sub-task summarizing verdict, pass/fail counts, any bugs discovered, and reference to `test-plans/{JiraTicket}-manual-report.md`.

#### C. Emit Live Dashboard Telemetry
- **If `PASS`**:
  ```bash
  npm run telemetry:emit -- --ticket {TicketOrKey} --agent manual-qa-agent --stage MANUAL_QA --step manual-exec --status passed --message "Verified {Passed}/{Total} scenarios live on Render staging (0 bugs)"
  npm run telemetry:emit -- --ticket {TicketOrKey} --agent manual-qa-agent --stage MANUAL_QA --step findings-sync --status passed --artifact "test-plans/{JiraTicket}-manual-report.md" --message "Saved live UI/API ground-truth report for script-agent"
  ```
- **If `BUG_FOUND` or `BLOCKED`**:
  ```bash
  npm run telemetry:emit -- --ticket {TicketOrKey} --agent manual-qa-agent --stage MANUAL_QA --step manual-exec --status failed --message "Application bug or blocker found during live manual QA: {short summary}"
  ```

---

## Strict Halt-on-Bug Policy
If live browser testing uncovers a **real application defect** (broken API, wrong business logic, missing required feature from acceptance criteria, crashing UI, or unhandled server `500` error):
1. Do **NOT** gloss over it or mark it passed.
2. Set `Overall Verdict: BUG_FOUND` in `test-plans/{JiraTicket}-manual-report.md`.
3. Emit `--status failed` telemetry for `MANUAL_QA:manual-exec`.
4. Return a clear **Bug Evidence Report** (exact repro steps, expected vs. actual, console/network errors, host-verified screenshots) so **`script-agent` and `qa-orchestrator-agent` halt immediately** without wasting effort writing Playwright specs against broken code.
