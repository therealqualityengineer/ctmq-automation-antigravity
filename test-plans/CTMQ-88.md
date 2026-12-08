# Test Plan: CTMQ-88 - Add Reports tab next to Client tab in primary navigation
**Jira Sub-task:** [QA Testing Antigravity](https://therealqualityengineer.atlassian.net/browse/CTMQ-94) (`CTMQ-94`)
**Status:** Automated & Verified (`4/4` Playwright tests passing — 100% first-run pass rate)

### Summary & Objectives
Verify that a **Reports** tab is added to the authenticated horizontal primary navigation bar (`PrimaryNav`) immediately after **Client** and before **Admin** (exact order: `Home | Orders | Long Term | Temp | Client | Reports | Admin`), routes to an authenticated `/reports` page inside `AppShell`, matches existing tab styling and active state, preserves `AdminSubNav` visibility strictly under `/admin`, enforces `ProtectedRoute` redirection for unauthenticated users, and introduces no report tables/forms/charts, backend APIs, or sidebar regressions.

### Preconditions & Setup
- Render + Neon staging environment is online and accessible via configured staging `URL` (`https://ctmq-7r5p.onrender.com`).
- Valid authenticated Staffing Admin credentials exist (`.auth_cookies.json` seeded via `customFixtures.ts`).
- Both authenticated and unauthenticated browser states are available (`authenticatedNavigationPage` and `navigationPage` fixtures).
- CTMQ-85 (`Orders` and `Long Term` primary navigation tabs) is applied on staging (tab order: `Home | Orders | Long Term | Temp | Client | Reports | Admin`).

### Test Scenarios & Automation Triage Matrix

| Scenario ID | Type | Description | Triage Disposition | Automation Coverage / Evidence | Testing Technique |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-01 | Positive | Primary Navigation Placement, Exact Order & Shell Chrome Integrity | `Automated (Bundled)` | [tests/reportsNavigation.spec.ts](../tests/reportsNavigation.spec.ts) — `TC-01` (verifies exact positional order `Home \| Orders \| Long Term \| Temp \| Client \| Reports \| Admin`, `Client` vs `Reports` computed typography/spacing & hover classes, header chrome, `select-none`, zero left sidebar) | Equivalence Partitioning |
| TC-02 | Positive | Reports Route Navigation, Shell Content & Hidden AdminSubNav | `Automated (Bundled)` | [tests/reportsNavigation.spec.ts](../tests/reportsNavigation.spec.ts) — `TC-02 & TC-05` (navigates `Client -> Reports`, asserts `/reports` URL, exclusive active tab classes `border-b-2 border-blue-900 text-blue-900`, `<main>` visible with zero tables/forms/inputs/charts, and `AdminSubNav` hidden on `/reports` vs visible on `/admin`) | State Transition Testing |
| TC-03 | Positive | Direct URL Access, Page Reload & Browser Back/Forward Transitions | `Automated (Standalone)` | [tests/reportsNavigation.spec.ts](../tests/reportsNavigation.spec.ts) — `TC-03` (direct `gotoReports()`, `reloadPage()`, `clickAdmin()`, `goBack()` to `/reports`, `goForward()` to `/admin`, verifying active state & `AdminSubNav` toggling) | State Transition Testing |
| TC-04 | Negative | Unauthenticated Direct Access Redirects to Login | `Automated (Standalone)` | [tests/reportsNavigation.spec.ts](../tests/reportsNavigation.spec.ts) — `TC-04` (unauthenticated `navigationPage.gotoReports()` redirects to `/login` with `reportsLink` hidden) | Security Boundary / Equivalence Partitioning |
| TC-05 | Positive | Existing Primary Nav Tabs, Admin Sub-Nav & Logout Regression from `/reports` | `Automated (Bundled) + Partially Skipped (Already Automated)` | `Reports <-> Client` and `Reports <-> Admin` (`AdminSubNav` isolation) bundled in `TC-02 & TC-05`; baseline 6-tab & Logout checks already covered in [tests/ordersLongTermNavigation.spec.ts](../tests/ordersLongTermNavigation.spec.ts) (`CTMQ-85`) and verified live in [CTMQ-88-manual-report.md](./CTMQ-88-manual-report.md) | Decision Table / Regression |
| TC-06 | Edge | Responsive Full-Width Layout & No Unintended Report API / UI Leakage | `Manual / One-Time Check` | Verified live in external Chrome at `1280x800` & `768x1024` (`scrollWidth === viewportWidth`, `asideCount: 0`, `0` `/api/reports*` calls) — documented in [CTMQ-88-manual-report.md](./CTMQ-88-manual-report.md). Zero left sidebar & zero report widgets also asserted in `TC-01`/`TC-02`. | Boundary Value Analysis |

### Automation Assets
- **Spec**: `tests/reportsNavigation.spec.ts` (`4` lean Playwright tests)
- **Page Objects Updated**: `pages/NavigationPage.ts` (added `reportsLink`, `mainContent`, `mainReportWidgets`, `gotoReports()`, `clickReports()`); reused `AdminPage.adminSubNav` and `BasePage` style helpers
- **Fixtures Reused**: `authenticatedNavigationPage`, `navigationPage`, `adminPage` (`fixtures/customFixtures.ts` — no new fixture needed)
- **Test Data**: `test-data/reportsNavData.ts` (reuses `ordersNavData.tabs`, `ordersNavData.urls`, `ordersNavData.styles`)
- **Manual QA Report**: `test-plans/CTMQ-88-manual-report.md` (`6/6 PASS`)

### Execution Results
- **Command**: `npx playwright test tests/reportsNavigation.spec.ts`
- **Result**: `4/4 passed` in `9.9s` (first-run pass rate: `100%`)
