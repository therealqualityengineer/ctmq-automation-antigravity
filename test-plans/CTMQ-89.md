# Test Plan: CTMQ-89 - [Reports] Add Temp Profile link on Reports page
**Jira Sub-task:** [QA Testing Antigravity](https://therealqualityengineer.atlassian.net/browse/CTMQ-103) (`CTMQ-103`)
**Status:** Automated & Verified (`4/4` Playwright tests passing — 100% first-run pass rate)

### Summary & Objectives
Verify that the **Reports** landing page (`/reports`) displays a category card styled consistently with `AdminPage` (`General Settings`) containing an exclusive **Temp Profile** link to `/reports/temp-profile`, that clicking it renders a minimal authenticated `TempProfileReportPage` placeholder inside `AppShell` while keeping the **Reports** tab active in `PrimaryNav` and `AdminSubNav` hidden, that direct navigation/reload/browser history and unauthenticated `/login` redirection work cleanly, and that no report filters, data tables, export actions, extra report links, left sidebar, or backend report API calls are introduced.

### Preconditions & Setup
- Render + Neon staging environment is online and accessible via configured staging `URL` (`https://ctmq-7r5p.onrender.com`).
- Valid authenticated Staffing Admin credentials exist (`.auth_cookies.json` seeded via `customFixtures.ts`).
- Both authenticated and unauthenticated browser sessions are available (`authenticatedReportsPage` and `reportsPage` fixtures).
- Prerequisite **CTMQ-88** (`/reports` tab and route) is deployed on staging.

### Test Scenarios & Automation Triage Matrix

| Scenario ID | Type | Description | Triage Disposition | Automation Coverage / Evidence | Testing Technique |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-01 | Positive | Reports Landing Page Card, AdminPage Style Parity & Exclusive `Temp Profile` Link | `Automated (Bundled)` | [tests/reports/tempProfileReport.spec.ts](../tests/reports/tempProfileReport.spec.ts) — `TC-01` (verifies `<section aria-label="Temp Reports">`, `TEMP REPORTS` header bar, `Temp` subsection heading, exclusive `Temp Profile` link `/reports/temp-profile`, computed style parity vs `AdminPage` General Settings card, zero report widgets, zero left sidebar) | Equivalence Partitioning |
| TC-02 | Positive | `Temp Profile` Link Navigation, Placeholder Page, Active `Reports` Tab & Hidden `AdminSubNav` | `Automated (Standalone)` | [tests/reports/tempProfileReport.spec.ts](../tests/reports/tempProfileReport.spec.ts) — `TC-02` (clicks `Temp Profile`, verifies `/reports/temp-profile`, `<h1>Temp Profile</h1>` with `text-xl font-semibold text-slate-900`, `"Temp Profile report coming soon."`, `← Back to Reports` link, zero report widgets/sidebar, exclusive active `Reports` tab, hidden `AdminSubNav`, and return to `/reports` via both back link and primary tab) | State Transition Testing |
| TC-03 | Positive | Direct URL Access, Page Reload & Browser Back/Forward Transitions | `Automated (Standalone)` | [tests/reports/tempProfileReport.spec.ts](../tests/reports/tempProfileReport.spec.ts) — `TC-03 & TC-05` (direct `gotoTempProfileReport()`, `reloadPage()`, `/reports/temp-profile` $\leftrightarrow$ `/admin` and `/reports` $\leftrightarrow$ `/reports/temp-profile` Back/Forward history with active tab & `AdminSubNav` toggling) | State Transition Testing |
| TC-04 | Negative | Unauthenticated Direct Access to `/reports/temp-profile` Redirects to `/login` | `Automated (Standalone)` | [tests/reports/tempProfileReport.spec.ts](../tests/reports/tempProfileReport.spec.ts) — `TC-04` (unauthenticated `reportsPage.gotoTempProfileReport()` redirects to `/login` with `reportsLink` and placeholder heading hidden) | Security Boundary / Equivalence Partitioning |
| TC-05 | Positive | Cross-Module Navigation, Admin General Settings Cards & Logout Regression | `Automated (Bundled) + Partially Skipped (Already Automated)` | `AdminSubNav` & General Settings card intactness from `/reports/temp-profile` embedded in `TC-03 & TC-05`; baseline 6-tab & Logout regression already covered in [tests/long-term-orders/ordersLongTermNavigation.spec.ts](../tests/long-term-orders/ordersLongTermNavigation.spec.ts) (`CTMQ-85`) & [tests/reports/reportsNavigation.spec.ts](../tests/reports/reportsNavigation.spec.ts) (`CTMQ-88`) and verified live in [CTMQ-89-manual-report.md](./CTMQ-89-manual-report.md) | Decision Table / Regression |
| TC-06 | Edge | Responsive Full-Width Layout & Zero Unintended Report API / UI Leakage | `Manual / One-Time Check` | Verified live in visible Chrome at `1280x800` & `768x1024` (`scrollWidth === clientWidth`, `asideCount: 0`, `0` `/api/reports*` calls, `0` console/page errors) — documented in [CTMQ-89-manual-report.md](./CTMQ-89-manual-report.md). Zero sidebar & zero report widgets also guarded in `TC-01`/`TC-02`. | Boundary Value Analysis |

### Automation Assets
- **Spec**: `tests/reports/tempProfileReport.spec.ts` (`4` lean Playwright tests)
- **Page Objects**:
  - New: `pages/ReportsPage.ts` (extends `BasePage` — encapsulates `/reports` Temp Reports card & `/reports/temp-profile` placeholder locators/actions)
  - Reused: `pages/NavigationPage.ts`, `pages/AdminPage.ts`, `pages/BasePage.ts` (`getElementComputedStyles`, `getElementClassName`)
- **Fixtures**: Added `reportsPage` and `authenticatedReportsPage` in `fixtures/customFixtures.ts`; reused `navigationPage` and `adminPage`
- **Test Data**: `test-data/tempProfileReportData.ts` (reuses `reportsNavData.urls`, `reportsNavData.styles`, `reportsNavData.tabs`)
- **Manual QA Report**: `test-plans/CTMQ-89-manual-report.md` (`6/6 PASS`)

### Execution Results
- **Primary Spec**: `npx playwright test tests/reports/tempProfileReport.spec.ts` $\rightarrow$ **`4/4 passed`** in `8.0s` (first-run pass rate: `100%`)
- **Regression Check**: `npx playwright test tests/reports/reportsNavigation.spec.ts` $\rightarrow$ **`4/4 passed`** in `7.1s`
