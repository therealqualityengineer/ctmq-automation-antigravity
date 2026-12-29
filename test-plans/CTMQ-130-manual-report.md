# Manual QA Verification Report — CTMQ-130

- **Executed At**: 2026-12-29T08:20:51+05:30
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon)
- **Overall Verdict**: `PASS`
- **Summary**: 6/6 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Primary Navigation Placement, Exact 8-Tab Order & Shell Chrome Integrity | PASS | Verified exact 8-tab order `Home \| Orders \| Long Term \| Temp \| Client \| Reports \| Accounting \| Admin` (`Accounting` at `x=570` between `Reports` `x=475` and `Admin` `x=689`), identical computed styles (`15px`, `500`, `16px` horizontal padding), `select-none` on `#root > div`, `asideCount: 0`, `sidebarMatches: 0`. | Automate (Bundled — Shell & Nav Parity) |
| TC-02 | Accounting Landing Page Cards (`/accounting`), Style Parity & Conditional Submenu | PASS | Clicking `Accounting` routes to `/accounting`, activates `Accounting` (`border-blue-900 text-blue-900`, `aria-current="page"`), displays `AccountingSubNav` (`Timecard`, `Invoicing`) while `AdminSubNav` is absent, and renders two cards styled identically to `AdminPage` & `ReportsPage` (`border-slate-300 bg-white`, `bg-slate-200` uppercase header): `TIMECARDS AND RATES` (evolved header from subsequent Rate/Holiday Groups stories; contains `Timecards` / `View/Edit Time Cards` link) and `INVOICING` (`Invoicing` / `View/Print Invoices`). Zero third-party branding. | Automate (Bundled — Landing Cards & Submenu) |
| TC-03 | Timecard & Invoicing Navigation via Landing Cards, Subtabs & Back Link | PASS | Both `View/Edit Time Cards` card link and `Timecard` subtab navigate to `/accounting/timecards` with active `Accounting` + `Timecard` (`bg-blue-900 text-white`, `aria-current="page"`), working `← Back to Accounting` return link, and Timecard Manager content (upgraded by deployed CTMQ-131). Both `View/Print Invoices` card link and `Invoicing` subtab navigate to `/accounting/invoicing` with active `Accounting` + `Invoicing`, `<h1>View/Print Invoices</h1>`, `"View/Print Invoices coming soon."`, and working `← Back to Accounting`. Direct subtab toggle `Timecard -> Invoicing` flips active highlight cleanly. | Automate (Standalone — Child Routes & Subtab Transitions) |
| TC-04 | Direct URL Access, Page Reload, Browser Back/Forward & Submenu Isolation | PASS | Direct URL navigation and full reload preserved route, content, and active states on `/accounting`, `/accounting/timecards`, and `/accounting/invoicing`. Navigating `/accounting/timecards -> /admin -> /reports` cleanly swapped `AccountingSubNav -> AdminSubNav -> no subnav`, and browser Back/Forward restored each route and submenu state accurately. | Automate (Standalone — Direct URL, Reload & History Isolation) |
| TC-05 | Unauthenticated Direct Access to `/accounting*` Routes Redirects to `/login` | PASS | Fresh unauthenticated context visiting `/accounting`, `/accounting/timecards`, and `/accounting/invoicing` redirected all 3 routes to `/login` with `Accounting` nav hidden (`false`) and `subNavCount: 0`. | Automate (Parameterized Loop — Unauth Redirects) |
| TC-06 | Responsive Full-Width Layout & Shell Stability Across Viewports | PASS | Verified `/accounting`, `/accounting/timecards`, and `/accounting/invoicing` at `1280x800` and `768x1024`: `scrollWidth === clientWidth` (`overflow: false`), `asideCount: 0`, `pageErrors: []`, zero unexpected API failures. | Manual / One-Time Check (Already Verified Live) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**:
  - `/accounting`
  - `/accounting/timecards`
  - `/accounting/invoicing`
  - `/admin`, `/reports`, `/login`
- **PrimaryNav (`nav.border-b.border-slate-200.bg-white`)**:
  - Exact tab order (8 links): `Home` (`/`), `Orders` (`/orders`), `Long Term` (`/long-term`), `Temp` (`/temp`), `Client` (`/client`), `Reports` (`/reports`), `Accounting` (`/accounting`), `Admin` (`/admin`).
  - Active class: `border-blue-900 text-blue-900` + `aria-current="page"`.
  - Inactive class: `border-transparent text-slate-600 hover:border-blue-200 hover:text-blue-900`.
- **Conditional `AccountingSubNav` (`div.border-b.border-slate-200.bg-slate-100`)**:
  - Contains exactly 2 links: `Timecard` (`/accounting/timecards`) and `Invoicing` (`/accounting/invoicing`).
  - Active subtab class: `bg-blue-900 text-white` + `aria-current="page"`.
  - Inactive subtab class: `text-slate-600 hover:bg-blue-50 hover:text-blue-900`.
  - Hidden on `/admin` (where `AdminSubNav` shows `User Manager`) and `/reports` (no subnav wrapper rendered).
- **Accounting Landing Page (`/accounting`)**:
  - Grid container: `div.grid.grid-cols-1.gap-6.md:grid-cols-2.lg:grid-cols-3`.
  - **Card 1**: `<section aria-label="Timecards and Rates">` — header `TIMECARDS AND RATES` *(evolved from `TIMECARDS` by subsequent deployed Accounting stories `CTMQ-135+`)*, subheadings `<h3>Timecards</h3>` and `<h3>Rates and Holidays</h3>`, links:
    - `View/Edit Time Cards` (`/accounting/timecards`)
    - `Manage Rate Groups` (`/accounting/rate-groups`) *(subsequent story)*
    - `Manage Holiday Groups` (`/accounting/holiday-groups`) *(subsequent story)*
  - **Card 2**: `<section aria-label="Invoicing">` — header `INVOICING`, subheading `<h3>Invoicing</h3>`, link:
    - `View/Print Invoices` (`/accounting/invoicing`)
  - Exact computed style parity with `AdminPage` (`GENERAL SETTINGS`) and `ReportsPage` (`TEMP REPORTS`): `borderColor: oklch(0.869 0.022 252.894)`, `backgroundColor: rgb(255, 255, 255)`, header `backgroundColor: oklch(0.929 0.013 255.508)`.
- **Child Pages**:
  - `/accounting/timecards`: `← Back to Accounting` (`/accounting`) link present and functional; page upgraded by deployed `CTMQ-131` to `<section aria-label="Timecard Manager">` (`<h1>Timecard Manager</h1>`) and `<section aria-label="Go Direct to Timecards">` (`<h2>Go Direct to Timecards</h2>`). Do **not** assert `"View/Edit Time Cards coming soon."` since `CTMQ-131` has already replaced the placeholder body!
  - `/accounting/invoicing`: `← Back to Accounting` (`/accounting`) link present and functional; retains CTMQ-130 placeholder `<h1 class="text-xl font-semibold text-slate-900">View/Print Invoices</h1>` and `<p>View/Print Invoices coming soon.</p>` (`0` inputs, `0` tables).
- **Timing / DOM Quirks Observed**:
  - `Accounting` primary tab stays `aria-current="page"` on both `/accounting/timecards` and `/accounting/invoicing`.
  - `AdminSubNav` and `AccountingSubNav` share the exact same wrapper class (`div.border-b.border-slate-200.bg-slate-100`) without an `aria-label` on `<nav>`, so Page Objects should distinguish them by their scoped links (`Timecard`/`Invoicing` vs `User Manager`).
- **Console / Network Health**: Clean (`0` page errors, `0` unexpected failed requests; only expected `401 /api/auth/me` on `/login` before sign-in).

## 3. Existing Flow Regression Spot-Checks
- `/admin` General Settings card & `AdminSubNav` (`User Manager`): PASS — intact when navigating from `/accounting/timecards`.
- `/reports` Temp Reports card & hidden subnav: PASS — intact when navigating from `/admin` and `/accounting`.
- Impact Note for `script-agent`: Because `PrimaryNav` now has 8 tabs (adding `Accounting` between `Reports` and `Admin`), existing specs asserting the prior 7-tab array (`tests/reports/reportsNavigation.spec.ts`, `tests/long-term-orders/ordersLongTermNavigation.spec.ts`) should be checked via `graph:affected` and updated if needed.

## 4. Bugs / Defects Found
- *(None — all 6 verified scenarios passed on Render staging)*

## 5. Staging Test Data Cleanup
- No persistent records created (read-only navigation/UI feature).
