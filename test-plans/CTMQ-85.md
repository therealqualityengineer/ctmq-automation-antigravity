# Test Plan: CTMQ-85 - Add Orders and Long Term tabs to primary navigation
**Jira Parent:** [CTMQ-85](https://therealqualityengineer.atlassian.net/browse/CTMQ-85)
**Jira Sub-task:** [QA Testing Antigravity (CTMQ-93)](https://therealqualityengineer.atlassian.net/browse/CTMQ-93)
**Status:** Automated & Verified (100% Passing — 4/4 in 9.3s)
**Manual QA Report:** `test-plans/CTMQ-85-manual-report.md` (6/6 PASS in external Chrome)

### Summary & Objectives
Verify that **Orders** (`/orders`) and **Long Term** (`/long-term`) tabs are added to the authenticated primary navigation bar in the exact relative order `Home | Orders | Long Term | Temp | Client | ... | Admin`, matching existing tab styling and rendering dedicated pages inside `AppShell` with proper route protection, `AdminSubNav` isolation, responsive full-width layout, and zero regression to existing modules.

### Preconditions & Setup
- Deployed staging application (Render + Neon) is reachable.
- Authenticated Staffing Admin credentials (`qaengineer`) are available for authenticated scenarios.
- Unauthenticated browser context (no session cookies) is available for route-guard verification.

### Test Scenarios & Automation Triage Matrix

| Scenario ID | Type | Description | Test Steps | Expected Result | Testing Technique | Automation Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC-01 | Positive | Primary Navigation Order, Styling & Global Chrome Preservation | 1. Log in as an authenticated Staffing Admin and land on Home.<br>2. Inspect the horizontal primary navigation bar tabs and order.<br>3. Inspect global header chrome (CTMQ logo, signed-in user full name, Logout control, `select-none` chrome behavior, absence of left sidebar).<br>4. Verify **Orders** and **Long Term** tabs match typography, spacing, and inactive/hover styling of existing tabs. | Primary navigation displays `Home`, `Orders` (immediately after `Home`), `Long Term` (immediately after `Orders`), `Temp`, `Client`, ..., `Admin`. Both new tabs match existing tab styling and hover cues; full-width horizontal header chrome is intact with no left sidebar. | Equivalence Partitioning | **Automated (Bundled / Loop)** — `tests/ordersLongTermNavigation.spec.ts` (`TC-01`) |
| TC-02 | Positive | Orders & Long Term Tab Navigation, Active Highlight & Page Heading/Chrome | 1. Click **Orders** in primary navigation.<br>2. Verify URL is `/orders`, **Orders** tab shows active state (`border-b-2`, `border-blue-900`, `text-blue-900`), other tabs are inactive, and `AdminSubNav` is hidden.<br>3. Verify the page renders inside `AppShell` with standard heading (`text-xl font-semibold text-slate-900`).<br>4. Click **Long Term** and repeat checks for `/long-term`. | Clicking **Orders** and **Long Term** navigates to `/orders` and `/long-term` respectively, activates the selected tab exclusively, keeps `AdminSubNav` hidden, and displays standard headings inside `AppShell`. | State Transition Testing | **Automated (Bundled / Loop)** — `tests/ordersLongTermNavigation.spec.ts` (`TC-02 & TC-05` parameterized over `ordersNavData.newTabs`) |
| TC-03 | Positive | Direct URL Access, Page Reload & Browser Back/Forward Navigation | 1. While authenticated, navigate directly to `/orders` and refresh the page.<br>2. Navigate directly to `/long-term` and refresh the page.<br>3. Use browser **Back** to return to `/orders`, then browser **Forward** to return to `/long-term`. | Direct URL access and page reloads render `/orders` and `/long-term` cleanly without errors and preserve the active tab highlight. Browser Back and Forward accurately restore the corresponding route, heading, and active tab state. | State Transition Testing | **Automated (Standalone)** — `tests/ordersLongTermNavigation.spec.ts` (`TC-03`) |
| TC-04 | Negative | Unauthenticated Direct Access Guard for `/orders` and `/long-term` | 1. In an unauthenticated browser context, navigate directly to `/orders`.<br>2. Verify immediate redirection to `/login`.<br>3. Navigate directly to `/long-term`.<br>4. Verify immediate redirection to `/login`. | Both `/orders` and `/long-term` are protected by `ProtectedRoute`; unauthenticated direct visits redirect to `/login` without exposing `AppShell` or navigation tabs. | Error Guessing / Security | **Automated (Bundled / Loop)** — `tests/ordersLongTermNavigation.spec.ts` (`TC-04` parameterized over `ordersNavData.newTabs`) |
| TC-05 | Positive | Regression Check — Existing Tabs, `AdminSubNav` Visibility & Logout Workflow | 1. From `/admin`, confirm `AdminSubNav` is visible, then switch to `/orders` and `/long-term` and verify `AdminSubNav` hides immediately.<br>2. Verify existing **Home**, **Temp**, **Client**, **Admin**, and **Logout** workflows remain intact. | `AdminSubNav` is strictly scoped to `/admin` and hidden on `/orders` and `/long-term`; all existing modules and Logout remain unchanged. | State Transition Testing | **Bundled + Skipped (Already Automated)** — `AdminSubNav` isolation bundled into `TC-02 & TC-05` in `tests/ordersLongTermNavigation.spec.ts`; existing tab & Logout regression already covered in `tests/tempNavigation.spec.ts`, `tests/clientNavigation.spec.ts`, `tests/adminNavigation.spec.ts` |
| TC-06 | Edge | Responsive Full-Width Layout & Scope Exclusion Verification | 1. Visit `/orders` and `/long-term` across desktop (`1280x720`) and tablet (`768x1024`) viewports.<br>2. Confirm full-width layout with no left sidebar, clean single-row horizontal navigation alignment, and zero horizontal overflow. | Both pages maintain clean responsive full-width layout with no left sidebar and no overflow across viewports. | Boundary Value Analysis | **Manual / One-Time Check** — Verified live in external Google Chrome (`test-plans/CTMQ-85-manual-report.md`); excluded from permanent Playwright suite to avoid low-ROI viewport bloat |

### Automation Assets
- **Test Spec**: `tests/ordersLongTermNavigation.spec.ts` (4 consolidated tests, 4/4 passed in 9.3s on first run)
- **Page Objects Reused & Extended**:
  - `pages/NavigationPage.ts` (extended with `ordersLink`, `longTermLink`, `appShellRoot`, `gotoOrders()`, `gotoLongTerm()`, `clickOrders()`, `clickLongTerm()`, `getPrimaryTabLink()`, `clickPrimaryTab()`, `reloadPage()`)
  - `pages/AdminPage.ts` (reused `adminSubNav` via unauthenticated `adminPage` fixture)
  - `pages/BasePage.ts` (reused `getElementClassName()`, `getElementComputedStyles()`, `navigate()`)
- **Fixtures Reused**: `authenticatedNavigationPage`, `navigationPage`, `adminPage` from `fixtures/customFixtures.ts`
- **Test Data**: `test-data/ordersNavData.ts`

### Required Test Data
- Authenticated Staffing Admin credentials (`qaengineer`)
- Target routes: `/orders`, `/long-term`, `/`, `/temp`, `/client`, `/admin`, `/login`
- Relative primary navigation tab order: `Home` (0) → `Orders` (1) → `Long Term` (2) → `Temp` (3) → `Client` (4) → ... → `Admin`
- Viewport configurations (Manual QA): Desktop (`1280x720`) and Tablet (`768x1024`)
