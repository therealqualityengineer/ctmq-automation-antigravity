# Test Plan: CTMQ-130 - [Accounting] Add Accounting tab next to Reports with Timecard and Invoicing subtabs and landing page cards
**Jira Sub-task:** [QA Testing Antigravity](https://therealqualityengineer.atlassian.net/browse/CTMQ-147) (`CTMQ-147`)
**Status:** Automated & Verified (`4/4` CTMQ-130 Playwright tests + `47/47` affected navigation regression tests passing — `52/52` total including auth setup)

### Summary & Objectives
Verify that an **Accounting** primary navigation tab is placed immediately between **Reports** and **Admin** (`Home | Orders | Long Term | Temp | Client | Reports | Accounting | Admin`), renders a conditional horizontal **AccountingSubNav** (`Timecard`, `Invoicing`) exclusively on `/accounting*` routes, displays a structured `/accounting` landing page with **TIMECARDS** (`View/Edit Time Cards`) and **INVOICING** (`View/Print Invoices`) cards matching Admin/Reports card styling, supports navigation to `/accounting/timecards` and `/accounting/invoicing` with `← Back to Accounting` return links, and complies with direct navigation, reload, browser history, `/login` auth protection, and full-width no-sidebar shell rules.

### Preconditions & Setup
- Render + Neon staging environment is online and accessible (`https://ctmq-7r5p.onrender.com`).
- Valid authenticated Staffing Admin session (`storageState` `.auth/admin.json` via `fixtures/customFixtures.ts`) and fresh unauthenticated context are available.
- Previous navigation tabs (`Home`, `Orders`, `Long Term`, `Temp`, `Client`, `Reports`, `Admin`) are deployed on staging.

### Test Scenarios & Automation Triage Matrix

| Scenario ID | Type | Description | Triage Disposition | Automation Coverage / Evidence | Testing Technique |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-01 | Positive | Primary Navigation Placement, Exact 8-Tab Order & Shell Chrome Integrity | `Automated (Bundled)` | [tests/accounting/accountingNavigation.spec.ts](../tests/accounting/accountingNavigation.spec.ts) — `TC-01 & TC-02` (verifies exact positional adjacency `Home \| Orders \| Long Term \| Temp \| Client \| Reports \| Accounting \| Admin`, computed style parity vs `Reports`, header logo/logout, `select-none`, zero left sidebar) | Equivalence Partitioning |
| TC-02 | Positive | Accounting Landing Page Cards (`/accounting`), Style Parity & Conditional Submenu | `Automated (Bundled)` | [tests/accounting/accountingNavigation.spec.ts](../tests/accounting/accountingNavigation.spec.ts) — `TC-01 & TC-02` (verifies `/accounting`, active `Accounting` primary tab, conditional `AccountingSubNav` showing `Timecard` & `Invoicing` while `AdminSubNav` is hidden, responsive grid, `TIMECARDS...` & `INVOICING` cards with `AdminPage` computed style parity) | Equivalence Partitioning |
| TC-03 | Positive | Timecard & Invoicing Navigation via Landing Cards, Subtabs & Back Link | `Automated (Standalone)` | [tests/accounting/accountingNavigation.spec.ts](../tests/accounting/accountingNavigation.spec.ts) — `TC-03` (navigates via card links & subtabs to `/accounting/timecards` & `/accounting/invoicing`, verifies active `Accounting` + mutually exclusive active subtab, `Invoicing` placeholder & `Timecards` heading, `← Back to Accounting` returns, and direct `Timecard ↔ Invoicing` subtab toggle) | State Transition Testing |
| TC-04 | Positive | Direct URL Access, Page Reload, Browser Back/Forward & Submenu Isolation | `Automated (Standalone + Loop)` | [tests/accounting/accountingNavigation.spec.ts](../tests/accounting/accountingNavigation.spec.ts) — `TC-04` (loops direct navigation + full reload over `/accounting`, `/accounting/timecards`, `/accounting/invoicing`, verifies `/accounting/timecards → /admin → /reports` submenu isolation and Back/Forward restoration) | State Transition Testing |
| TC-05 | Negative | Unauthenticated Direct Access to `/accounting*` Routes Redirects to `/login` | `Automated (Parameterized Loop)` | [tests/accounting/accountingNavigation.spec.ts](../tests/accounting/accountingNavigation.spec.ts) — `TC-05` (loops unauthenticated visits across `/accounting`, `/accounting/timecards`, `/accounting/invoicing` verifying `/login` redirect and hidden `Accounting` nav & `AccountingSubNav`) | Security Boundary / Equivalence Partitioning |
| TC-06 | Edge | Responsive Full-Width Layout & Shell Stability Across Viewports | `Manual / One-Time Check` | Verified live in external Chrome at `1280x800` & `768x1024` across all 3 routes (`scrollWidth === clientWidth`, `asideCount: 0`, `0` page errors) — documented in [CTMQ-130-manual-report.md](./CTMQ-130-manual-report.md). Zero sidebar & `select-none` also guarded in `TC-01 & TC-02`. | Boundary Value Analysis |

### Automation Assets
- **Spec**: `tests/accounting/accountingNavigation.spec.ts` (`4` lean Playwright tests tagged `@regression`, `@CTMQ-130`, `@module:accounting`)
- **Page Objects**:
  - New: `pages/AccountingPage.ts` (extends `BasePage` — encapsulates `AccountingSubNav`, `/accounting` category cards, and child page actions/locators)
  - Updated: `pages/NavigationPage.ts` (added `accountingLink`, `gotoAccounting()`, `clickAccounting()`)
  - Reused: `pages/AdminPage.ts`, `pages/BasePage.ts` (`getElementComputedStyles`, `getElementClassName`)
- **Fixtures**: Added `accountingPage` and `authenticatedAccountingPage` in `fixtures/customFixtures.ts`; reused `authenticatedNavigationPage`, `navigationPage`, `adminPage`
- **Test Data**: `test-data/accountingNavData.ts` (reuses `reportsNavData` & `tempProfileReportData`)
- **Manual QA Report**: `test-plans/CTMQ-130-manual-report.md` (`6/6 PASS`)

### Execution Results
- **Command**: `npx playwright test tests/accounting/accountingNavigation.spec.ts tests/admin/adminNavigation.spec.ts tests/clients/clientNavigation.spec.ts tests/common/postCreateViewMode.spec.ts tests/long-term-orders/ordersLongTermNavigation.spec.ts tests/reports/reportsNavigation.spec.ts tests/reports/tempProfileReport.spec.ts tests/temps/tempNavigation.spec.ts`
- **Result**: `52/52 passed` (`4/4` new `CTMQ-130` tests + `47/47` affected navigation regression tests + `1` auth setup; `0` failed, `0` flaky) in `55.1s` (repaired in 1 RCA attempt after fixing missing `shellSelectNoneClass` test-data constant and upgrading subtab active checks to auto-retrying web-first assertions; `triage:check-diff` PASSED).
