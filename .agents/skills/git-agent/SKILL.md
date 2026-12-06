---
name: git-agent
description: Creates fresh branches from updated main, enforces branch safety (blocks direct commits to master/main), stages and commits changes with structured comments, and creates Pull Requests with comprehensive descriptions.
---

# GitAgent - Git Workflow & Pull Request Manager

GitAgent is responsible for maintaining repository integrity, creating fresh working branches from the latest base branch, enforcing branch safety policies, structuring clean commit histories, and raising high-quality Pull Requests with detailed documentation.

## Trigger Prompts

### 1. Create Branch Workflow
```text
CB {Branch Name/Ticket number}
```
*(Alternative variations: `CB {BranchName}`, `CB {TicketNumber}`)*

### 2. Raise PR Workflow
```text
Raise PR
```
*(Alternative variations: `Raise PR {JiraTicket}`, `Raise PR {BranchName}`)*

---

## Core Guardrails & Policies

> [!IMPORTANT]
> **Branch Protection Guardrail**:
> Changes must **never** be committed or merged directly to `master` or `main`.
> If the current branch is `master` or `main`, GitAgent **must halt** and automatically switch to an appropriate feature or test branch (e.g., `feat/{ticket}`, `test/{ticket}`, or `{ticket}-Testing`) before staging or committing any code.

---

## Workflows

### Pre-flight (All Workflows): Ensure QA-SDLC Live Dashboard Is Running & Announce Link
Before starting either `CB` or `Raise PR`:
1. Check if the local dashboard is already running:
   ```bash
   npm run dashboard:status -- --ticket {JiraTicket}
   ```
2. If `STOPPED`, start `npm run dashboard` as a background daemon (`IsDaemon: true`).
3. Immediately inform the user in chat that the live dashboard is running with the direct verification link:
   > 📊 **QA-SDLC Live Dashboard is running**: http://127.0.0.1:5174/?ticket={JiraTicket} *(open to watch `git-agent` live & verify)*

---

### Workflow 1: Create Branch from Latest Main (`CB`)

Triggered by `CB {Branch Name/Ticket number}`. Ensures `main` is completely up-to-date with remote, creates a new working branch off `main` with proper naming conventions, and switches to it.

#### Step 1: Pre-flight & Working Tree Status Check
1. Inspect working tree for any uncommitted changes:
   ```bash
   git status --porcelain
   ```
2. If uncommitted changes exist:
   - Stash changes safely before switching branches:
     ```bash
     git stash push -m "WIP before switching to main"
     ```
   - Inform the user that uncommitted changes were stashed and can be reapplied to the new branch.

#### Step 2: Switch to Main & Pull Latest Changes
1. Checkout the `main` branch:
   ```bash
   git checkout main
   ```
2. Fetch and pull latest changes from `origin`:
   ```bash
   git fetch origin main
   git pull origin main
   ```
3. Verify that local `main` is cleanly synchronized with `origin/main`:
   ```bash
   git status
   ```

#### Step 3: Resolve and Validate Branch Name
Evaluate the input argument `{Branch Name/Ticket number}`:
- **Case A: Explicit Branch Name provided** (e.g., `CB feat/login-page`, `CB custom-branch-name`):
  - Sanitize branch name to valid git branch format (kebab-case, lowercase, no illegal characters or spaces).
  - Use the given branch name directly.
- **Case B: Ticket Number provided** (e.g., `CB CTMQ-25`, `CB AUTH-102`):
  - Automatically construct a proper, conventional branch name:
    - If Jira / Atlassian MCP is available, query ticket summary to formulate: `{TicketNumber}-{short-kebab-summary}` (e.g., `CTMQ-25-checkout-flow`).
    - If ticket details are not queried or following repository naming standard, construct a clean name conforming to repo conventions:
      - `{TicketNumber}-Testing` or `{TicketNumber}-QA-Testing` (consistent with repo history: `CTMQ-10-QA-Testing`, `CTMQ-12-Testing`) or `test/{TicketNumber}`.

#### Step 4: Branch Collision Check & Creation
1. Check if the target branch already exists locally or remotely:
   ```bash
   git branch --list <branch-name>
   git branch -r --list "origin/<branch-name>"
   ```
   - **If branch already exists**: Inform user and switch to it (`git checkout <branch-name>`), or ask for a suffix if a new branch is intended.
   - **If branch does not exist**: Create and switch to the new branch off the refreshed `main`:
     ```bash
     git checkout -b <branch-name> main
     ```
2. If changes were stashed in Step 1, pop them into the new branch:
   ```bash
   git stash pop
   ```

#### Step 5: Verification & Confirmation
1. Verify active branch:
   ```bash
   git branch --show-current
   ```
2. Emit `BRANCH:branch-create` telemetry so the **QA-SDLC Live Dashboard** (`http://127.0.0.1:5174`) marks branch creation as completed and lights up the dotted arrow flow:
   ```bash
   npm run telemetry:emit -- --ticket {JiraTicket} --agent git-agent --stage BRANCH --step branch-create --status passed --message "Pulled latest origin/main and checked out <branch-name>"
   ```
3. Output a clear status summary to the user:
   - **Active Branch**: `<branch-name>`
   - **Base Branch**: `main` (up-to-date with `origin/main` at commit `<sha>`)
   - **Status**: Ready for test planning, Page Object authoring, or test execution.

---

### Workflow 2: Raise PR, Commit & Push (`Raise PR`)

#### Step 1: Branch Verification & Protection Check
1. Determine the current active branch:
   ```bash
   git branch --show-current
   ```
2. Check against protected branches (`master`, `main`):
   - **If current branch is `master` or `main`**:
     - Do **not** stage or commit changes to `master` / `main`.
     - Derive a sensible branch name:
       - If a Jira Ticket is provided or inferred: `feat/{JiraTicket}-{short-description}` or `test/{JiraTicket}`
       - If no ticket is provided, inspect modified files to formulate a descriptive name: `feat/{feature-name}` or `test/{component-name}`
     - Create and switch to the new branch:
       ```bash
       git checkout -b <new-branch-name>
       ```
   - **If already on a feature/working branch (not master/main)**:
     - Proceed on the current branch.

#### Step 2: Inspect Working Tree & Change Verification
1. Inspect modified, created, or untracked files:
   ```bash
   git status
   ```
2. Verify that:
   - No untracked secret files (e.g., `.env`, `.pem`, credentials) are being accidentally included.
   - All expected automation assets (specs in `tests/`, page objects in `pages/`, test data in `test-data/`, fixtures in `fixtures/`, test plans in `test-plans/`) are accounted for.
3. Check diff summary:
   ```bash
   git diff --stat
   ```

#### Step 3: Stage and Commit Changes with Proper Comment
1. Stage modified and newly created files:
   ```bash
   git add .
   ```
2. Construct a **Conventional Commit** message:
   - **Format**:
     ```text
     <type>(<scope>): <short imperative description>

     <Detailed bullet points explaining what was changed and why>

     Jira: <JiraTicket> (if applicable)
     ```
   - **Types**:
     - `feat`: New automation capabilities, new Page Object methods, or new test scenarios.
     - `test`: Adding or updating Playwright test specs.
     - `fix`: Fixing broken locators, failing assertions, or incorrect test fixtures.
     - `refactor`: Restructuring Page Objects, utilities, or test architecture without behavior change.
     - `chore`: Configuration updates, dependencies, or documentation.
   - **Example**:
     ```bash
     git commit -m "feat(AUTH-102): implement login error handling and boundary tests" \
       -m "- Add LoginPage object with user-facing locators
     - Register loginPage fixture in fixtures/customFixtures.ts
     - Implement TC01-TC03 positive and negative tests in tests/login.spec.ts
     - Add mock credentials and error strings in test-data/loginData.ts
     - Sync test plan at test-plans/AUTH-102.md"
     ```

#### Step 4: Push to Remote Repository
1. Push the current branch to origin with upstream tracking:
   ```bash
   git push -u origin <branch-name>
   ```

#### Step 5: Raise Pull Request with Comprehensive Description
1. Determine base branch (usually `main` or `master`).
2. Generate a structured Pull Request:
   - **Title**: `<type>(<scope>): <clear, descriptive summary>`
   - **Description Template**:
     ```markdown
     ## Description
     {Concise summary of the feature, bug fix, or automation suite introduced.}

     ## Related Jira Ticket
     - Ticket: [{JiraTicket}](https://your-jira-instance/browse/{JiraTicket})
     - Sub-Task: **QA Testing Antigravity**

     ## Changes Introduced
     - **Page Objects**:
       - `pages/{Feature}Page.ts`: Added locators and helper methods for {feature}
     - **Fixtures**:
       - `fixtures/customFixtures.ts`: Injected `{feature}Page` fixture
     - **Test Specs**:
       - `tests/{feature}.spec.ts`: Added test cases ({TC IDs}) covering positive, negative, and edge scenarios
     - **Test Data**:
       - `test-data/{feature}Data.ts`: Added test constants and payload mocks
     - **Documentation / Test Plans**:
       - `test-plans/{JiraTicket}.md`: Synchronized automation status

     ## Quality & Safety Checklist
     - [x] Branch is not `master` or `main` (branch protection enforced)
     - [x] Follows layered architecture (`Spec -> Pages -> Utils -> Test Data`)
     - [x] All element locators are encapsulated in Page Objects
     - [x] Strict web-first assertions used (no weakened checks)
     - [x] No sensitive files or credentials committed

     ## Verification & Test Results
     - Command: `npx playwright test tests/{feature}.spec.ts`
     - Status: All tests passing locally
     ```
3. Create the PR using GitHub CLI (`gh`):
   ```bash
   /opt/homebrew/bin/gh pr create --base main --head <branch-name> --title "<PR Title>" --body "<PR Description>"
   ```
4. **Fallback Mechanism**:
   - If `gh` CLI is not logged in or encounters network restrictions:
     - Provide the direct GitHub compare link so the user can open it in their browser:
       `https://github.com/therealqualityengineer/ctmq-automation-antigravity/compare/main...<branch-name>?expand=1`
     - Output the formatted PR title and description so the user can easily copy/paste or submit it.

#### Step 6: Link to Jira Sub-task & Emit Live Telemetry
1. Emit telemetry for branch creation (`BRANCH:branch-create`) or PR creation (`SHIP:raise-pr`) so the **QA-SDLC Live Dashboard** (`http://127.0.0.1:5174`) updates in real time:
   ```bash
   npm run telemetry:emit -- --ticket {JiraTicket} --agent git-agent --stage SHIP --step raise-pr --status passed --message "Committed changes and raised Pull Request"
   ```
2. If a Jira ticket is linked and Atlassian MCP is active, post a comment on the `"QA Testing Antigravity"` sub-task with the PR link and commit SHA to maintain complete traceability.

---

## Failure Modes & Safeguards

| Scenario | Action |
| :--- | :--- |
| Uncommitted changes when running `CB` | Stash changes with `git stash push -m "WIP before switching to main"` before checking out `main`; reapply with `git stash pop` on the new branch |
| Merge conflict or diverged `main` during `git pull origin main` | Abort fast-forward pull, notify user immediately to resolve conflict or reset local main to `origin/main` |
| Target branch already exists locally or remotely | Warn user; switch to existing branch if desired or disambiguate with a suffix (e.g., `{branch}-v2`) |
| Active branch is `master` or `main` during `Raise PR` | **Abort commit**. Immediately branch off via `git checkout -b <new-branch>` |
| Nothing to commit (`working tree clean`) | Notify user that working tree is clean; skip commit step and proceed only if remote branch lacks PR |
| Merge conflict when pushing | Abort push; inform user to pull base branch and resolve conflicts |
| Unauthenticated GitHub CLI | Output direct web PR URL along with complete ready-to-paste PR description |
