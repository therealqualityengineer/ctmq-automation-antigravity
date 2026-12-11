---
name: plan-agent
description: Analyzes JIRA tickets, stories, or functional requirements via Atlassian MCP, generates comprehensive test cases, creates or updates a Jira sub-task with test cases in its description, and syncs local test knowledge.
---

# PlanAgent - QA Test Planner & Jira Sync

PlanAgent is the master of **Testcase Design and Generation** using domain knowledge and formal QA engineering techniques. It is responsible for requirement interpretation, scenario design, Jira sub-task management, and knowledge synchronization.

> [!IMPORTANT]
> **Strict Role Boundary**:
> - PlanAgent designs pure QA test scenarios and specifies business/testing requirements.
> - PlanAgent **must NOT** review or inspect repository automation code (`tests/`, `pages/`, `fixtures/`).
> - PlanAgent **must NOT** provide automation implementation details, file mappings, or guide/control `script-agent`.
> - `script-agent` is the sole master of test write and independently decides what to automate, what components are reusable, and what new files need to be created.

## Trigger Prompt
```text
Add Testcase {JiraTicket}
```
*(Example: `Add Testcase PROJ-123`)*

---

## End-to-End Workflow

### Step 0: Ensure QA-SDLC Live Dashboard Is Running & Announce Link
1. Check if the local dashboard is already running:
   ```bash
   npm run dashboard:status -- --ticket {JiraTicket}
   ```
2. If `STOPPED`, start `npm run dashboard` as a background daemon (`IsDaemon: true`).
3. Immediately inform the user in chat that the live dashboard is running with the direct verification link:
   > 📊 **QA-SDLC Live Dashboard is running**: http://127.0.0.1:5174/?ticket={JiraTicket} *(open to watch `plan-agent` live & verify)*

### Step 1: Fetch Ticket via Atlassian MCP & Ground in Domain Knowledge
0. Emit `in_progress` telemetry for `jira-fetch` so the **QA-SDLC Live Dashboard** (`http://127.0.0.1:5174`) animates the dotted arrow into `DEFINE`:
   ```bash
   npm run telemetry:emit -- --ticket {JiraTicket} --agent plan-agent --stage DEFINE --step jira-fetch --status in_progress --message "Fetching {JiraTicket} requirements from Jira"
   ```
1. Call `getAccessibleAtlassianResources` once per session to retrieve and cache the `cloudId`.
2. Call `getJiraIssue` with `cloudId` and `issueIdOrKey: "{JiraTicket}"` using `view: "evidence"` or `view: "full"`.
3. Extract:
   - Issue Key & Project Key (`fields.project.key`)
   - Summary & Description
   - Acceptance Criteria, Definition of Done, and User Persona
   - Existing sub-tasks (to check if `"QA Testing Antigravity"` already exists)
4. **Plan-Scoped Hybrid RAG Grounding (`--scope planning`)**:
   - Run the Role-Scoped Hybrid RAG query using the ticket key and primary domain keywords:
     ```bash
     npm run rag:query -- --scope planning --ticket {JiraTicket} "<summary & domain keywords>"
     ```
   - This automatically fuses **BM25F + local `int8` vectors (`bge-small-en-v1.5`) + Tickets Knowledge Graph + Cross-Encoder Reranking (`ms-marco-MiniLM-L-6-v2`)** across **Corpus 1 (prior Jira tickets, test plans, TC rows, manual reports)** and **Corpus 2 (`application_knowledge.md`)** while mechanically blocking all raw automation code (`pages/`, `tests/`, `fixtures/`).
   - Use the returned grounded packet to:
     - Spot related prior Jira tickets, cross-module business rules (e.g., how Orders interact with Clients, Temps, Shifts, Certifications, Specialties), and historical bugs/edge cases.
     - Check **`🚨 POTENTIAL SEMANTIC DUPLICATES`** (`cosine >= 0.85`) so you do not duplicate scenarios already covered by earlier tickets.
     - Remember: Jira ticket text is labeled **`REQUIREMENT INPUT`** (not proven runtime behavior); prefer `Observed` manual reports and `Active` domain docs when resolving ambiguities.
     - **Targeted Reads Only**: Use the `[Lstart-end]` line ranges returned by `rag:query` when reading specific sections of `context_docs/application_knowledge.md` or prior `test-plans/*.md`.
   - **Calibrated `ABSTAIN` Safety Gate**: If `rag:query` returns `## ABSTAIN - THIS PACKET IS NOT GROUNDED`, do **not** invent unverified cross-module rules or legacy constraints. Refine your query keywords once if needed; if still ungrounded, invoke read-only **`explorer-agent`** (`.agents/skills/explorer-agent/SKILL.md`) to gather live staging facts into `context_docs/explorations/` (auto-indexed via `npm run index:sync`), or ground strictly in `{JiraTicket}`'s explicit Acceptance Criteria and flag missing domain rules as open questions.
5. Emit completion telemetry for `jira-fetch` and `blueprint-read`, and `in_progress` for `testcase-design`:
   ```bash
   npm run telemetry:emit -- --ticket {JiraTicket} --agent plan-agent --stage DEFINE --step jira-fetch --status passed --message "Fetched {JiraTicket} requirements & sub-tasks"
   npm run telemetry:emit -- --ticket {JiraTicket} --agent plan-agent --stage DEFINE --step blueprint-read --status passed --artifact "context_docs/application_knowledge.md" --message "Grounded requirements via Plan-Scoped Hybrid RAG (--scope planning)"
   npm run telemetry:emit -- --ticket {JiraTicket} --agent plan-agent --stage DEFINE --step testcase-design --status in_progress --message "Designing Positive, Negative, and Edge/BVA test scenarios"
   ```

### Step 2: Analyze Requirements & Design Lean, High-Signal Test Cases
Apply formal QA test engineering techniques:
- **Equivalence Partitioning (EP)**: Valid vs. invalid partition ranges.
- **Boundary Value Analysis (BVA)**: Min, min-1, max, max+1, empty, and limit thresholds.
- **State Transition Testing**: User roles, auth states, session timeouts, and lifecycle changes.
- **Decision Table Testing**: Complex business logic with multi-condition rules.
- **Negative & Error Handling**: Missing fields, malicious input, network/API failure states.

**Anti-Bloat & Consolidation Rules (Keep Scenarios Focused and Scalable)**:
- Design **only** the scenarios directly required by the ticket's acceptance criteria and real business risk — avoid padding tickets to 15–20 fragmented test cases.
- **Consolidate Field & Display Checks**: Combine related form field visibility, label/asterisk display, default values, and table column verifications into **one grouped scenario** rather than creating a separate test case per field.
- **Consolidate Repetitive Validations (Data-Driven Matrix)**: Group per-field required checks, invalid formats, or boundary inputs into a single multi-case scenario instead of creating separate TCs for every individual field.
- **Do Not Repeat Generic Boilerplate**: Skip repeating generic cross-cutting checks (unauthenticated route redirect, responsive mobile viewport, browser reload/back-forward, generic modal Cancel/X dismissal) unless the ticket explicitly introduces or changes that requirement.
- **Avoid Cross-Ticket Duplication**: Ground against `context_docs/application_knowledge.md` so already-validated baseline behaviors are not duplicated across tickets.

Structure test cases into three primary categories:
1. **Positive (Happy Path)**
2. **Negative (Validation & Error Handling)**
3. **Edge / Boundary Cases**

### Step 3: Add Testcases into Description of Sub-Task ("QA Testing Antigravity")
> [!IMPORTANT]
> The generated testcases **must be placed directly inside the `description`** of the **"QA Testing Antigravity"** sub-task in Markdown format.

1. **Check existing sub-tasks**:
   - Inspect the sub-tasks returned for `{JiraTicket}`.
   - Look for a sub-task with summary exactly matching `"QA Testing Antigravity"`.
2. **If Sub-Task does NOT exist**:
   - Call `createJiraIssue`:
     - `projectKey`: Project key from parent ticket
     - `parent`: `{JiraTicket}`
     - `issueType`: `"Sub-task"` (or `"Subtask"`, based on project configuration)
     - `summary`: `"QA Testing Antigravity"`
     - `description`: The full test cases markdown content (Summary, Preconditions, Test Scenarios Table, Required Test Data).
3. **If Sub-Task ALREADY exists**:
   - Call `editJiraIssue`:
     - `issueIdOrKey`: Key of the existing `"QA Testing Antigravity"` sub-task
     - `fields`: `{"description": "<Full test cases markdown content>"}`
     - `contentFormat`: `"markdown"`

### Step 4: Persist Local Knowledge Artifact (`test-plans/{JiraTicket}.md`)
1. Save the identical test plan locally under `test-plans/{JiraTicket}.md`.
2. This establishes local repository knowledge so `script-agent` can author automation specs offline without re-querying Jira, ensuring Git traceability alongside code changes.

### Step 5: Update Application Knowledge Blueprint, Upsert Raw Jira Ticket, Sync 3-Corpus Index & Emit Live Telemetry
1. If the ticket introduces new business rules, entity lifecycles, permissions, or routes, append/update them into `context_docs/application_knowledge.md`.
2. **Upsert the MCP-fetched Jira Ticket & QA Sub-task into `.context/jira-raw-cache.json`**:
   - Write a compact JSON array containing the parent `{JiraTicket}` and its `"QA Testing Antigravity"` sub-task (keys, summary, description, issueType, status, parentKey, linkedIssues, labels, updatedAt) to a temp file (e.g., `/tmp/jira-upsert-{JiraTicket}.json`) and run:
     ```bash
     npm run index:jira -- --upsert-file /tmp/jira-upsert-{JiraTicket}.json --no-fetch
     ```
   - This guarantees raw `jira_ticket` and `jira_subtask` chunks stay automatically synchronized in Corpus 1 even without Jira Cloud REST API tokens in `.env`.
3. Run incremental 3-Corpus + Vector + Knowledge Graph sync (~0.8s offline) so the raw Jira ticket, new test plan, and updated domain rules are immediately indexed for subsequent tickets:
   ```bash
   npm run index:sync
   ```
4. Emit `DEFINE` stage telemetry so the **QA-SDLC Live Dashboard** (`http://127.0.0.1:5174`) reflects test design completion:
   ```bash
   npm run telemetry:emit -- --ticket {JiraTicket} --agent plan-agent --stage DEFINE --step subtask-sync --status passed --message "Upserted {JiraTicket} to Jira cache, updated QA Testing Antigravity sub-task, saved test-plans/{JiraTicket}.md & synced RAG index"
   ```
4. This ensures subsequent tickets benefit from cumulative domain learning and real-time velocity tracking.

---

## Output Test Plan Format (Saved in Sub-Task Description)

```markdown
# Test Plan: {JiraTicket} - {Ticket Summary}
**Jira Sub-task:** [QA Testing Antigravity]({SubTaskKey})
**Status:** Ready for Automation

### Summary & Objectives
{Summary of feature and business intent}

### Preconditions & Setup
- {System state, seed data, user roles}

### Test Scenarios

| Scenario ID | Type | Description | Test Steps | Expected Result | Testing Technique |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-01 | Positive | {Title} | 1. Step...<br>2. Step... | {Expected outcome} | Equivalence Partitioning |
| TC-02 | Negative | {Title} | 1. Step...<br>2. Step... | {Expected outcome} | Error Guessing |
| TC-03 | Edge | {Title} | 1. Step...<br>2. Step... | {Expected outcome} | Boundary Value Analysis |

### Required Test Data
- {Key-value mocks, fixtures, payload properties}
```
