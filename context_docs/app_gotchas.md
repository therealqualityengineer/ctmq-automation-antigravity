# Application Quirks, Timing & RCA Gotchas Memory Bank

This living register records practical DOM quirks, timing workarounds, locator patterns, and Root Cause Analysis (RCA) findings discovered during test automation and exploratory probing.

> [!IMPORTANT]
> **Continuous Learning Rule**:
> - **ScriptAgent**: Before writing tests or running RCA, review this file to avoid re-debugging known application quirks.
> - **After RCA / Probe Verification**: When a test failure or DOM inspection reveals a new trick or timing fix, append it here and link the corresponding `scratch/probe-*.ts` script if one was used.

---

## 1. Authentication & Session Persistence
- **Symptom / Quirk**: Navigating directly to protected routes (e.g. `/admin`, `/temps`) triggers redirect to `/login` if session storage/cookies are invalid.
- **Solution**:
  - Fixtures and probe scripts read `.auth_cookies.json` to inject session cookies before `page.goto()`.
  - If redirect to `/login` occurs, submit credentials from `.env` (`$Staffing_USERNAME` / `$Staffing_PASSWORD`), wait for `page.waitForURL(/\/(?!login).*/)`, and serialize updated cookies back to `.auth_cookies.json`.
- **Reference Probe**: [scratch/probe-client-auth.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-client-auth.ts)

---

## 2. Table Loading & Async Data Rows
- **Symptom / Quirk**: Tables (e.g. Temps, Clients, Status Options, Certifications, Specialties) render an initial empty state or skeleton loader before `tbody tr` rows are rendered via API fetch. Additionally, querying `tableHeaders.allInnerTexts()` immediately upon page load can return an empty array (`[]`) before the table component mounts its `<thead>`.
- **Solution**:
  - Avoid raw `expect(page.locator('tbody tr')).toHaveCount(N)` immediately after page load.
  - Wait for network idle or wait for the skeleton/loading spinner to detach: `await expect(page.locator('.loading-indicator')).toHaveCount(0)`.
  - Always enforce web-first assertion on table and first header before evaluating column headers: `await expect(pageObject.table).toBeVisible()` and `await expect(pageObject.tableHeaders.first()).toBeVisible()`.
  - Alternatively, use `await page.locator('tbody tr').first().waitFor({ state: 'visible' })` before evaluating row counts or cell text.
- **Reference Probes**:
  - [scratch/probe-tbody-loading.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-tbody-loading.ts)
  - [scratch/probe-data-rows.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-data-rows.ts)

---

## 3. Admin Status Options & Modal Dialogs
- **Symptom / Quirk**: "Add Status Option" button opens a modal dialog (`[role="dialog"]`). Form input fields inside the modal may not be instantly focusable due to CSS transition/animation.
- **Solution**:
  - Always wait for dialog visibility: `await expect(page.getByRole('dialog')).toBeVisible()`.
  - Scope inputs directly to dialog locator: `const dialog = page.getByRole('dialog'); await dialog.getByLabel('Name').fill(...)`.
  - When closing, verify dialog detaches (`toBeHidden()`) before asserting table row additions.
- **Reference Probes**:
  - [scratch/probe-status-options.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-status-options.ts)
  - [scratch/probe-status-options-create.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-status-options-create.ts)
  - [scratch/probe-status-options-duplicate.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-status-options-duplicate.ts)

---

## 4. Delete Confirmations & Cascade Warnings
- **Symptom / Quirk**: Clicking delete on an entity triggers an asynchronous confirmation modal. Attempting to delete an item linked to active temps shows a non-dismissible or specific error modal.
- **Solution**:
  - Capture both modal states: confirm dialog (`getByRole('dialog')`) and error toast/modal (`.error-modal`).
  - Always wait for modal to finish transition before interacting with the "Confirm Delete" button.
- **Reference Probes**:
  - [scratch/probe-delete-ctmq-55.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-delete-ctmq-55.ts)
  - [scratch/probe-error-modal.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-error-modal.ts)

---

## 5. Form Field Validation & HTML5 Validity State
- **Symptom / Quirk**: Some forms use native browser HTML5 validation (`:invalid`, `checkValidity()`), while others use custom React/Vue error text below the input.
- **Solution**:
  - Leverage `BasePage.isFieldInvalid(locator)` to inspect both native validity states (`validity.valueMissing`, `validity.typeMismatch`) and visible DOM error messages.
  - Do not use arbitrary sleeps to wait for validations; trigger blur by pressing `Tab` (`BasePage.pressTab()`).
- **Reference Probes**:
  - [scratch/probe-temp-validations.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-temp-validations.ts)
  - [scratch/probe-shift-edit-validation.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-shift-edit-validation.ts)

---

## 6. Fixture Chaining & Multi-Page Test Navigation
- **Symptom / Quirk**: Injecting multiple authenticated page fixtures (e.g., `authenticatedSpecialtiesPage`, `authenticatedShiftsPage`, `authenticatedOrderTypesPage`) into the same test function causes Playwright fixture initialization chaining on the shared `page` instance. The test begins on whichever route was initialized last (e.g., `/admin/status-options`), causing locators belonging to previously initialized fixtures to timeout or fail with `element not found`.
- **Solution**:
  - In cross-page comparison or multi-page verification tests, inject a single primary authenticated fixture (e.g., `authenticatedShiftsPage`) to establish the authenticated session, and pass unauthenticated Page Objects (e.g., `specialtiesPage`, `certificationsPage`, `orderTypesPage`, `statusOptionsPage`).
  - Sequentially navigate to each page (`await pageObj.gotoXYZ()`), wait explicitly for key landmarks (`await expect(pageObj.heading).toBeVisible()`), and then execute assertions.
  - Additionally, avoid calling unawaited `locator.count()` during page transitions because `count()` resolves immediately without auto-waiting; always enforce web-first assertion (e.g., `await expect(pageObj.heading).toBeVisible()`) prior to counting semantic elements.
- **Reference Probes**:
  - [scratch/probe-admin-headings.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-admin-headings.ts)
  - [scratch/probe-admin-headings-layout.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-admin-headings-layout.ts)

---

## 7. Dynamic Status Options & Temp/Client Status Length Constraint (`CTMQ-75`)
- **Symptom / Quirk**:
  1. While `/api/admin/status-options` allows status option names up to 100 characters, the backend `Temp` and `Client` create/update DTOs enforce `[MaxLength(16)]` on the `Status` field. Submitting a status string longer than 16 characters to `POST`/`PUT /api/temps` or `/api/clients` triggers a `400` ASP.NET model validation error (`The field Status must be a string or array type with a maximum length of '16'.`) prior to reaching the controller's dynamic `status_options` validation.
  2. On `/temp/new`, `/temp/:id`, `/client/new`, and `/client/:id`, `#status` `<option>` elements are populated asynchronously via `GET /api/admin/status-options?entityType={Temp|Client}&status=Active&pageSize=500`. When viewing or editing a record whose assigned status was later inactivated (`isActive: false`), the UI dynamically appends the record's existing status option to `#status` so the value is preserved.
- **Solution**:
  - Keep custom status option names used in Temp/Client E2E and API validation tests `<= 16` characters (via `statusOptionsData.dynamicDropdowns.generateShortStatus(prefix)`).
  - Wait for `networkidle` and first `<option>` attachment inside `BaseTempFormPage.getStatusOptionTexts()` / `getSelectedStatus()` and `ClientDetailPage.getStatusOptionTexts()` / `getSelectedStatus()` before reading option texts or selected values.
- **Reference Probe**:
  - [scratch/probe-dynamic-status-options.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-dynamic-status-options.ts)

---

## 8. Admin Certifications `mappedSpecialties` API Shape & `FieldRow` Required Asterisk (`CTMQ-78` & `CTMQ-80`)
- **Symptom / Quirk**:
  1. `GET /api/admin/certifications` returns `mappedSpecialties` as a comma-separated string (e.g. `"Cardiology, Pediatrics"` or `""`) rather than a JSON array, and uses `status: "Active" | "Inactive"`. Calling `.filter()` directly on `cert.mappedSpecialties` throws a `TypeError`. Additionally, a certification's `mappedSpecialties` token casing (e.g., `"Cardiology"`) may differ from the canonical active specialty record's `name` (`"cardiology"`), causing Playwright's case-sensitive `selectOption({ label })` on `#specialty` to time out if the raw token is used directly.
  2. On `/temp/new`, `/temp/:id`, `/client/new`, and `/client/:id`, mandatory field labels render their red asterisk via `FieldRow` as `<span class="ml-0.5 text-red-600" aria-hidden="true">*</span>` inside the label element. Because `Certification` and `Specialty` are HTML5 `required` on `/temp/new`, any Temp creation test that omits them is blocked client-side and times out waiting for `POST /api/temps`.
  3. In parallel Playwright runs (`2 workers`), asserting raw `totalCount` before and after a Zero Data Loss test can observe transient test entities created/cleaned up by a sibling worker.
- **Solution**:
  - Use `BaseTempFormPage.getActiveMappedCertAndSpecialtyViaApi()` (which normalizes both comma-separated strings and arrays, filters active records, and resolves the canonical `specialty.name` casing from `/api/admin/specialties`) in all Temp creation specs (`addTemp.spec.ts`, `tempMandatoryFields.spec.ts`, `postCreateViewMode.spec.ts`) to dynamically select valid mapped Certification/Specialty pairs.
  - Use `BasePage.getFieldLabel(label)` and `BasePage.getRequiredAsterisk(label)` (shared across `BaseTempFormPage` and `ClientDetailPage`) for asserting red asterisk presence/absence across Add and Edit Temp/Client pages.
  - When verifying Zero Data Loss via list endpoints in parallel worker suites, compare baseline permanent record IDs (filtering out transient worker-prefixed test records) rather than raw `totalCount`.

---

## 9. User Management `FeedbackBanner` Tag (`<p role="alert">`) & Native HTML5 `required` (`CTMQ-82`)
- **Symptom / Quirk**:
  1. On `/admin/users/new` and `/admin/users/:id`, `FeedbackBanner` renders as `<p role="alert">` (or `<p role="status">`) rather than `<div role="alert">`. Locators scoped strictly to `div[role="alert"]` fail to match error banners on User pages.
  2. On `/admin/users/new`, the 5 mandatory `<input>` elements carry the HTML5 `required` attribute, which intercepts empty form submission via browser-native validity before React's `handleSubmit()` runs unless either whitespace is entered or `form.noValidate = true` (`AddUserPage.disableNativeFormValidation()`) is set when testing React's custom `FeedbackBanner` and inline `<p class="mt-1 text-xs text-red-700">` error messages.
- **Solution**:
  - Use `page.locator('[role="alert"], [role="status"]').first()` for `feedbackBanner` on both `AddUserPage` and `UserDetailPage`.
  - Use `AddUserPage.disableNativeFormValidation()` when verifying React's dual `FeedbackBanner` + inline field error messages across all 5 mandatory fields on `/admin/users/new`.

---

## 10. Render + Neon Staging Cold Starts & Remote Latency
- **Symptom / Quirk**:
  1. The CTMQ staging environment runs on Render free tier (single container) backed by Neon free PostgreSQL (Singapore region). After ~10–15 minutes of inactivity, Render spins down the container (50s+ cold start) and Neon suspends compute.
  2. Cached `.auth_cookies.json` from a different host (e.g., old `localhost` cookies) causes silent auth rejection, and tight 2s cookie-verification timeouts cause false re-logins under cloud round-trip latency.
- **Solution**:
  - `utils/globalSetup.ts` wakes `${origin}/login` with retries (up to 120s) and prunes mismatched-domain cookies before Playwright workers launch.
  - `utils/envConfig.ts` normalizes `BASE_URL`/`URL` to origin and blocks `localhost`/`127.0.0.1` targets.
  - `fixtures/customFixtures.ts` verifies cookie domains against the staging hostname and uses an 8s header/redirect check + 30s login response timeout.
  - `utils/testCleanup.ts` uses a 15s `DELETE` timeout; `playwright.config.ts` sets `timeout: 60000`, `actionTimeout: 20000`, `navigationTimeout: 60000`.
  - Use `utils/dbClient.ts` (`DATABASE_URL` in `.env`) strictly for **READ-ONLY** Neon PostgreSQL `SELECT` verification steps (enforced by `assertReadOnlySql` + `BEGIN TRANSACTION READ ONLY`). Never execute DB writes or deletes.

---

## 11. Primary Navigation Evolution & `AdminSubNav` DOM Structure (`CTMQ-85` & `CTMQ-88`)
- **Symptom / Quirk**:
  1. `AdminSubNav` renders as `<div class="bg-slate-100 ...">` containing `<a href="/admin/users">User Manager</a>` rather than a second `<nav>` element. Counting `<nav>` tags to verify `AdminSubNav` visibility returns `1` even on `/admin`.
  2. On the shared Render staging deployment, follow-up stories can already be deployed alongside an earlier story under test (e.g., `CTMQ-88` adds `Reports` between `Client` and `Admin`, `CTMQ-86`/`CTMQ-87` add `New` buttons to `/orders` and `/long-term`, and `CTMQ-89` replaces the minimal `/reports` `<h1>` placeholder with a `<section aria-label="Temp Reports">` card containing `<h3 ...>Temp</h3>` and `<a href="/reports/temp-profile">Temp Profile</a>`). Asserting strict full-array tab equality or an empty `<h1>Reports</h1>` placeholder breaks once downstream stories are deployed.
- **Solution**:
  - Reuse `AdminPage.adminSubNav` (`page.locator('div.bg-slate-100').first()`) via the unauthenticated `adminPage` fixture alongside `authenticatedNavigationPage` to verify `AdminSubNav` visibility/hiding cleanly without fixture chaining.
  - Assert exact positional adjacency for newly added tabs (`homeIdx === 0`, `ordersIdx === homeIdx + 1`, `longTermIdx === ordersIdx + 1`, `tempIdx === longTermIdx + 1`, `clientIdx === tempIdx + 1`, `reportsIdx === clientIdx + 1`, `adminIdx > reportsIdx`) so tests strictly enforce ordering without breaking when future tabs are added downstream.
  - On `/reports`, assert `NavigationPage.mainContent` (`main`) visibility and zero report widgets (`NavigationPage.mainReportWidgets` — `main table, main form, main input, main select, main canvas`) rather than assuming a blank `<h1>` placeholder.
- **Reference Probe**: [scratch/probe-ctmq85-manual.mjs](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq85-manual.mjs)

---

## 12. Orders New Order Modal Lookups, Searchable Listboxes & Order Cleanup (`CTMQ-86`)
- **Symptom / Quirk**:
  1. In the **New Order** modal (`[role="dialog"][aria-labelledby="order-form-modal-title"]`), clicking **Browse** opens a panel headed `"Active Clients"` / `"Active Temps"`, whereas clicking **Search** (or pressing `Enter`) opens a panel headed `"Matching Active Clients"` / `"Matching Active Temps"` with an async loading state (`"Searching active clients..."`) before rendering results or `"No matches found."`.
  2. Open lookup panels render their own `"Close"` button inside `[role="dialog"]`, colliding with a generic `getByRole('button', { name: 'Close' })`.
  3. `#order-certification` and `#order-specialty` are custom searchable `<button aria-haspopup="listbox">` triggers whose options render inside `<ul role="listbox"><li>...</li></ul>` (not native `<select>` or `<button>` items).
  4. `GET /api/clients?status=Active` and `GET /api/temps?status=Active` return paginated objects `{ items, page, pageSize, totalCount }`, not top-level arrays.
  5. When parallel Playwright workers seed temporary Active Certifications/Specialties, sorting can place a worker's transient cert alphabetically ahead of permanent `RN`, causing a sibling worker to attach its test Temp to the transient cert and trigger `409` cleanup skips.
  6. `DELETE /api/orders/:id` is intentionally excluded from `CTMQ-86`.
- **Solution**:
  - In `OrdersPage.ts`, wrap `browseClients`, `searchClient`, `browseTemps`, and `searchTemp` with `Promise.all([page.waitForResponse(...), click/press])` and wait on the exact panel heading (`Active Clients` vs `Matching Active Clients`).
  - Scope the modal close button strictly to `dialog.locator('button[aria-label="Close"]')`.
  - Filter out worker-prefixed transient records (`Lkp_`, `Dyn_`, `Done_`, `Rapid_`, `Api_`, `OrdQA_`, `ManualQA_`) when discovering permanent baseline master records in `OrdersPage.seedTestMasterDataViaApi()`.
  - `utils/testCleanup.ts` supports `cleanup.trackOrder(id)` / `cleanup.trackCreated('order')` strictly via official REST `DELETE /api/orders/:id`. Because database access is **permanently read-only**, whenever `DELETE /api/orders/:id` is not yet implemented (`405`), `TestCleanup` skips it cleanly instead of touching PostgreSQL directly.
- **Reference Probe**: [scratch/probe-ctmq86-manual.mjs](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq86-manual.mjs)

---

## 13. Shared `OrderFormModal` Single Top Action Bar, Edit Order Trigger & `pg` `DATE` Timezone Trap (`CTMQ-97`)
- **Symptom / Quirk**:
  1. Per `CTMQ-97`, the shared `OrderFormModal` (`[role="dialog"][aria-labelledby="order-form-modal-title"]`) across **New Order** (`/orders`), **Edit Order #N** (`/orders`), and **New Long Term Order** (`/long-term`) renders **only** the single top action bar beneath the modal header (`card.children.length === 3`: Header, Top Action Bar, `overflow-y-auto` Form Body with `nextElementSibling === null`). Any legacy locator or test expecting `count === 2` or clicking `.nth(1)` (`'bottom'`) will fail.
  2. On `/orders`, opening an existing order in **Edit Order** mode is triggered by clicking the **Order ID `<button>`** in the first cell of `tbody tr` (not by clicking the row background or a separate "Edit" button).
  3. In `node-postgres` (`pg`), PostgreSQL `DATE` columns (e.g., `orders.job_date`) are deserialized as JavaScript `Date` objects at **local midnight** (`00:00:00` in machine timezone). Calling `.toISOString().slice(0, 10)` on machines east of UTC (e.g., `+05:30`) shifts the date back by 1 day (`2026-12-26` $\rightarrow$ `2026-12-25`).
- **Solution**:
  - Scope `OrdersPage.modalDialog` to `[role="dialog"][aria-labelledby="order-form-modal-title"]` so one shared Page Object handles New Order, Edit Order, and New Long Term Order cleanly, and assert `count === 1` for each toolbar action.
  - Use `OrdersPage.openEditOrderModalById(orderId)` targeting the Order ID `<button>` inside `tbody tr`.
  - Format PostgreSQL `DATE` columns directly in SQL (`to_char(job_date, 'YYYY-MM-DD') AS job_date`) inside `OrdersPage.getOrderFromDb()` so DB date assertions are 100% timezone-independent.
  - Use `cleanup.trackLongTermOrder(id)` / `cleanup.trackCreated('longTermOrder')` in `utils/testCleanup.ts` for API-only LIFO teardown (skips gracefully with a warning if `DELETE /api/long-term-orders/:id` returns `405`; **never** delete directly in PostgreSQL).
- **Reference Probe**: [scratch/probe-ctmq97-manual.mjs](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq97-manual.mjs)

---

## 14. Orders List Table Loading Row, Edit Modal Async Hydration, `500` Error Cell & Render WAF (`CTMQ-96`)
- **Symptom / Quirk**:
  1. Navigating to `/orders` initially renders a single `tbody tr` containing `"Loading…"` while `GET /api/orders` is in flight; generic `waitForSelector('table tbody tr')` resolves prematurely on the loading row.
  2. Clicking a blue Order ID `<button>` (`text-blue-600`) opens `Edit Order #{id}` and asynchronously hydrates form inputs/master selects; typing edits immediately after dialog visibility can be overwritten when hydration finishes.
  3. On `GET /api/orders` `500` failure, `/orders` renders the error inside a table cell (`<td class="px-4 py-6 text-center text-red-700">Could not load orders. Please try again.</td>`) with **no** `role="alert"` attribute.
  4. Sending literal SQL-injection payloads (e.g., `' OR 1=1 --`) to `GET /api/orders?search=...` on Render staging is intercepted at the Cloudflare/Render WAF edge with `403 Forbidden` before reaching the backend.
- **Solution**:
  - Use `OrdersPage.waitForOrdersTableLoaded()` (waits until `tbody` text is non-empty and !== `"Loading…"`) before inspecting rows or Order IDs.
  - `OrdersPage.openEditOrderModalById(orderId)` waits until both `#order-job-date` and `#order-shift` have non-empty hydrated values before returning.
  - Assert `500` fetch errors via `OrdersPage.tableErrorCell` (`main table tbody td.text-red-700`).
  - Test special-character search safety on staging with non-WAF strings such as `O'Connor & Co. #123` (`200 OK`).
- **Reference Probe**: [scratch/probe-ctmq96-manual.mjs](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq96-manual.mjs)

---

## 15. Temp & Client Post-Create View Transition, `replace: true` History & Inline `409` Error (`CTMQ-90`)
- **Symptom / Quirk**:
  1. Direct navigation to `/temp/:id` or `/client/:id` renders a brief async loading state before `h1` (`View Temp` / `View Client`) and form inputs mount; calling `areAllFieldsDisabled()` immediately after `waitForURL` can inspect zero inputs.
  2. Post-create navigation from `/temp/new` $\rightarrow$ `/temp/:id` and `/client/new` $\rightarrow$ `/client/:id` uses router `replace: true` and clears one-shot creation feedback state (`p[role="status"]` `"Temp created successfully."` / `"Client created successfully."`). Browser Back from `/:id` returns directly to `/temp` or `/client` (not `/new`), and Forward returns to `/:id` with no stale banner.
  3. Duplicate email (`409 Conflict`) on both `/temp/new` and `/client/new` renders an inline `<p class="mt-1 text-xs text-red-700">That email address is already in use.</p>` rather than `[role="alert"]`.
- **Solution**:
  - Always wait for `expect(pageHeading).toHaveText('View Temp' | 'View Client')` (or `editButton` visible) before checking `areAllFieldsDisabled()`.
  - Use `TempDetailPage.duplicateEmailError` and `ClientDetailPage.duplicateEmailError` (`getByText('That email address is already in use.')`) instead of `[role="alert"]` for `409` duplicate-email assertions.
  - Assert `expect(deleteButton).toBeHidden()` in Create and Edit modes (`Delete` is strictly View-mode-only).

---

## 16. Strictly Read-Only Database Policy & UI/API-Only Cleanup (Permanent Rule)
- **Rule / Guardrail**:
  1. All database access from the automation framework, agents (`manual-qa-agent`, `script-agent`, `qa-orchestrator-agent`), and `scratch/` probe scripts is **permanently and strictly READ-ONLY**.
  2. `utils/dbClient.ts` enforces dual-layer protection: `assertReadOnlySql()` rejects any mutating/DDL/DCL/locking/multi-statement SQL before hitting PostgreSQL, and every query runs inside `BEGIN TRANSACTION READ ONLY`.
  3. Data creation, modification, and deletion/cleanup MUST happen **exclusively through the application UI or available official backend REST APIs**. Never add DB `DELETE` fallbacks or open raw writable `pg` pools in `utils/testCleanup.ts`, Page Objects, or `scratch/` scripts. If a `DELETE` API endpoint returns `405` (not yet implemented), skip cleanup gracefully and log it.

---

## 17. Fixture `Promise.race` Dangling Waits, Mandatory Red Asterisk Strict-Mode Collisions & Staging Master Casing (`Jenkins Build #5 Triage`)
- **Symptom / Quirk**:
  1. Using `Promise.race([page.waitForURL(/\/login/, { timeout: 8000 }), header.waitFor(...)])` in `ensureAuthenticated()` leaves `page.waitForURL` dangling after the header resolves, logging spurious step timeouts/errors that also masked real test errors in `utils/monocartReport.ts` when step errors were appended after `node.errors`.
  2. Adding mandatory red asterisks (`<span aria-hidden="true" class="ml-0.5 text-red-600">*</span>`) across Temp, Client, and User forms caused strict-mode violations on `deleteErrorBanner` / `errorBanner` locators containing `span.text-red-600`, and dual `[role="alert"]` + inline `<p>` 409 conflict messages caused strict-mode violations on bare `page.getByText(...)` locators in `AddUserPage` / `UserDetailPage`.
  3. Staging Admin Master records can have mixed/lowercase names (e.g., `cardiology`, `bls`), causing case-sensitive checkbox/row/listbox matching and raw `mappedSpecialties` strings in `OrdersPage.seedTestMasterDataViaApi()` to mismatch rendered options.
- **Solution**:
  - In `fixtures/customFixtures.ts`, replace `Promise.race` with a single `headerReady.or(loginFormReady).waitFor(...)` check; in `utils/monocartReport.ts`, prefer top-level `node.errors` over `collectStepErrors()` when present.
  - Scope error banners to `[role="alert"], p.text-red-600, p.text-red-700` (never `span.text-red-600`) and 409 conflict locators to `page.locator('[role="alert"]').filter({ hasText: ... })`.
  - Match Admin Certifications/Specialties checkboxes and table first-column rows case-insensitively, normalize mapped specialty casing from `GET /api/admin/specialties?pageSize=200` in `OrdersPage` and `BaseTempFormPage`, and auto-enrich `TempDetailPage.createTempViaApi()` with an active mapped Certification + Specialty whenever omitted.

---

## 18. Admin Table Pagination Past Page 1, Parallel DB Count Races, Interleaved Order IDs & Async ZIP Hydration (`Jenkins Build #6 Triage`)
- **Symptom / Quirk**:
  1. `/admin/certifications` and `/admin/specialties` paginate 20 rows/page alphabetically. Once staging accumulates >20 records (e.g., from FK-protected order master records), newly created records starting with later letters (`PALS-QA-...`, `Pediatrics-QA-...`, `Orthopedics-QA-...`, `Specialty-100-Char-...`) land on Page 2, causing direct `getCertRow(name)` / `getSpecialtyRow(name)` visibility assertions to time out.
  2. Comparing global `COUNT(*)` before/after (`getCoreTableCountsFromDb()`) under parallel Playwright workers (`workers >= 2`) causes false-positive `Table <name> lost records` failures whenever a sibling worker's `cleanup` fixture deletes a transient test record mid-test.
  3. Asserting exact contiguous top Order IDs (`rowIds[0]`, `.slice(0, 3)`) in `ordersList.spec.ts` flakes when another parallel worker creates an intervening Order ID between seeded/created orders.
  4. `BaseTempFormPage.fillZip()` only waits a hardcoded `300ms`; immediately reading `getCountyOptionTexts()` can return `["None"]` before Render staging's ZIP lookup API responds.
- **Solution**:
  - Use `CertificationsPage.findCertRow(name)` and `SpecialtiesPage.findSpecialtyRow(name)` (which automatically fall back to query-matched `search(name)` when the row is not on Page 1), and match `search(query)` responses against `URL.searchParams` so reloads/refreshes cannot resolve `waitForResponse` prematurely.
  - For parallel-safe read-only DB integrity checks, use `OrdersPage.getCoreTableBaselineIdsFromDb()` + `verifyCoreTableBaselineIdsInDb()` (verifying every core table is non-empty and its permanent `MIN(id)` baseline row persists) alongside direct `getOrderFromDb(id)` checks (coercing `pg` `BIGINT` strings with `Number(...)`).
  - Assert strict descending order across all visible Order IDs AND filter `visibleIds` to the current test's own created IDs (`visibleIds.filter((id) => expectedIds.includes(id))`) to verify descending auto-refresh order safely under parallel workers.
  - Use web-first `expect.poll(() => page.getCountyOptionTexts()).toContain(...)` when verifying async ZIP-to-County dropdown hydration.

---

## 19. User Manager Async `"Loading…"` Row Race Condition (`CTMQ-5` / `TC-09`)
- **Symptom / Quirk**:
  - Navigating to `/admin/users` mounts `<table>` and `<thead>` immediately while `GET /api/admin/users?page=1&pageSize=20` is still in flight, rendering a single non-interactive placeholder row `<tr><td colspan="7">Loading…</td></tr>` inside `<tbody>`.
  - A generic `tbody tr` locator (`tableRows`) counts the `"Loading…"` row as `rowCount === 1`, causing `clickUserRow(0)` to click the non-interactive loading placeholder before real `<tr tabindex="0">` user rows hydrate, leaving the page on `/admin/users` instead of navigating to `/admin/users/:id`.
- **Solution**:
  - Scope `UserManagerPage.tableRows` strictly to interactive user rows (`page.locator('tbody tr[tabindex="0"]')`), add `UserManagerPage.waitForUserTableLoaded()` (waiting until `tbody` text is non-empty and not matching `/^Loading/i`), and call `waitForUserTableLoaded()` before counting/clicking rows in `clickUserRow()` and `userManagerAddUserButton.spec.ts` (`TC-09`).
- **Reference Probe**: [scratch/probe-user-table-row.mjs](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-user-table-row.mjs)

---

## 20. Admin Lookup Tables Async `"Loading ..."` Row & Tab vs Row-Name Button Collision (`CTMQ-91`)
- **Symptom / Quirk**:
  1. Navigating to `/admin/shifts`, `/admin/order-types`, or `/admin/status-options` mounts the `<table>` immediately with a single placeholder row `<tr><td colspan="N">Loading shift options...</td></tr>` while the API list fetch is in flight. Waiting only for `table tbody tr` to be visible resolves on the loading placeholder row before real data rows and their `Delete` buttons hydrate.
  2. On `/admin/order-types`, the `Per Diem` Order Type row renders its name `"Per Diem"` as a clickable `<button>` inside `<tbody>` (which opens the Edit modal). An unscoped `getByRole('button', { name: /^Per Diem$/i })` matches the row button instead of the category tab and unintentionally opens the Edit modal.
  3. On `POST /api/clients`, `clients.status` enforces a 16-character max length (`StringLength(16)`) and requires `zip` + `county` matching `zip_counties`.
- **Solution**:
  - Inherit `BaseAdminLookupPage` and call `waitForTableDataLoaded()` (which waits for any `Loading` cell to hide and the first row's `Delete` button to become visible) and wait for `Loading` to hide before asserting `td[colspan]` empty states.
  - Always scope Order Types and Status Options tab switches via `OrderTypesPage.clickPerDiemTab()` / `clickLongTermTab()` and `StatusOptionsPage.switchToClientTab()` / `switchToTempTab()` (scoped to `role="tab"` / non-table tab containers).
  - Keep ephemeral Client Status Option names `<= 16` characters when testing cross-entity status assignment on Clients.
- **Reference Probe**: [scratch/probe-ctmq91-manual.mjs](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq91-manual.mjs)

---

## 21. Certifications & Specialties Exact First-Cell Row Delete & Mapping Column Order (`CTMQ-92`)
- **Symptom / Quirk**:
  1. On `/admin/certifications` and `/admin/specialties`, short entity names like `RN` or `ER` appear as substrings inside other rows (e.g., `CRNA`, `LPN-RN`, or mapped specialty strings in column 2). Using a loose `hasText: name` row locator can click the wrong row's `Delete` button.
  2. Table columns are ordered `[Name (nth 0), Mapped Specialties / Certification Mapping (nth 1), Status (nth 2), Actions (nth 3)]` — reading `nth(2)` reads `Status` (`Active`) instead of the mapping column (`nth(1)`).
  3. Adding the `Actions` column increases table headers from 3 to 4; `tableHeaders` arrays in `test-data/certificationsData.ts`, `test-data/specialtiesData.ts`, and `test-data/adminBidirectionalMappingData.ts` must include `Actions`.
- **Solution**:
  - Inherit `BaseAdminLookupPage` in `CertificationsPage` and `SpecialtiesPage` and use `clickExactRowDelete(name)` (matching exact trimmed first `<td>` text case-insensitively) whenever deleting short or common lookup names.
  - Reuse `CertificationsPage.getMappedSpecialtiesFor(name)` and `SpecialtiesPage.getCertificationMappingFor(name)` (`td.nth(1)`) alongside `BaseAdminLookupPage.getMappingColumnFromReadOnlyDb()` for reciprocal mapping assertions.
- **Reference Probe**: [scratch/probe-ctmq92-manual.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq92-manual.ts)

---

## 22. Long Term Order Modal (`CTMQ-87`) — `LongTerm` Order Type Filtering, Date-Range Validation & `OrdersPage` Helper Return Shapes
- **Symptom / Quirk**:
  1. On `/long-term`, **New Long Term Order** shares `OrderFormModal` (`OrdersPage`), replaces `#order-job-date` with `#order-start-date` and `#order-end-date` (`type="date"`), and loads only Active `LongTerm` Order Types (`GET /api/admin/order-types?category=LongTerm`).
  2. Completed ticket **CTMQ-97** removed the duplicate bottom action bar on both `/orders` and `/long-term`; expecting 2 toolbar button instances will fail (exact count is `1` in the single top action bar).
  3. `OrdersPage.getFieldLabelAsteriskState(htmlFor)` returns `{ text, hasRedAsterisk }` (not `{ found }`), `OrdersPage.verifyCoreTableBaselineIdsInDb()` returns `Record<string, boolean>` (not a boolean scalar), and `ordersData.customTimes` keys are `overrideStart` / `overrideEnd`.
  4. `DELETE /api/long-term-orders/:id` is not yet implemented (`404`); `TestCleanup` skips it cleanly per the Strictly Read-Only DB Policy, and any seeded Client/Temp attached to a persisted Long Term Order will stay protected from deletion by FK guards.
- **Solution**:
  - Reuse `authenticatedLongTermPage` fixture (`OrdersPage`) and `OrdersPage.getLongTermOrderFromDb()` (formatting `start_date`/`end_date` with `to_char(..., 'YYYY-MM-DD')` to avoid `pg` local-midnight timezone shifts).
  - Include `LT*` prefixes (`LT`, `LTLkp`, `LTDyn`, `LTDone`, `LTRapid`, `LTApi`, `LTVal`) in `OrdersPage.seedTestMasterDataViaApi()`'s `isPermanentRecord` filter so parallel workers never collide with transient Long Term test master records.
- **Reference Probe**: [scratch/probe-ctmq87-manual.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq87-manual.ts)

---

## 23. Long Term Orders List & Edit Modal (`CTMQ-105`) — Async `GET` Hydration Overwrite, Column Index Shift & Search-Triggered `500`
- **Symptom / Quirk**:
  1. Clicking a blue `Long Term Order ID` button opens `Edit Long Term Order #<id>` with initial row props immediately visible while `GET /api/long-term-orders/{id}` + Admin lookups fetch asynchronously. Filling `#order-end-date` (or other inputs) before `GET /api/long-term-orders/{id}` resolves causes the returning response to overwrite the edit back to the pre-edit value.
  2. Sibling tickets (`CTMQ-107` / `CTMQ-108`) deployed alongside `CTMQ-105` insert a `Status` column (`O`/`F`/`V`) at index `1` on `/long-term` and append `, or status` to the search placeholder (`Search by Long Term Order ID, client, temp, certification, specialty, or status`), shifting hardcoded cell indices (`Job End Date` becomes index `5`, not `4`) and breaking exact-placeholder locators.
  3. On `GET /api/long-term-orders` `500` failure, `/long-term` renders `<td class="px-4 py-6 text-center text-red-700">Could not load long term orders. Please try again.</td>` (no `role="alert"`), and submitting `Search` with an unchanged query (`""` while already on page 1) does not trigger a new API request.
  4. Page heading on `/long-term` changed from `"Long Term"` to `"Long Term Orders"` in `CTMQ-105`, requiring `ordersData.headings.longTermPage` and `ordersNavData` to reflect `"Long Term Orders"`.
  5. Deployed `CTMQ-106`, `CTMQ-107`, and `CTMQ-111` also evolved `/orders` Edit Order modal (`Void Order` added to top bar + read-only `Status: Open` footer with `0` buttons as a 4th card child) and `/orders` table (`Status` and `LT Order ID` inserted after `Order ID`). Running Orders + Long Term specs in parallel (`2` workers) also exposes global `totalCount` / `getCoreTableCountsFromDb()` count races.
- **Solution**:
  - Use `OrdersPage.openEditLongTermOrderModalById(orderId)` which awaits the `GET /api/long-term-orders/{id}` response, verifies `#order-start-date`, `#order-end-date`, and `#order-shift` hydration, and allows React hydration effects to settle before edits.
  - Use `OrdersPage.searchInput = page.locator('main form input').first()` (shared across `/orders` and `/long-term`) and `OrdersPage.getRowByOrderIdAsMap(orderId)` to assert table cells by column header name instead of brittle numeric indices (applied to both `longTermList.spec.ts` and `ordersList.spec.ts`).
  - In `OrdersPage.getModalCardLayout()`, assert `trailingSiblingButtonCount === 0` on Edit Order modals (strictly preserving zero bottom action buttons while accommodating `CTMQ-107`'s read-only `Status` footer) and filter `topActionBarButtons` for the 4 core actions in exact order.
  - For parallel-worker safety across Orders/Long Term specs, use `verifyCoreTableBaselineIdsInDb()` instead of `getCoreTableCountsFromDb()`, and verify in-place `PUT` edits via client/ID-scoped API queries instead of global `totalCount`.
  - Use `OrdersPage.triggerLongTermFetchErrorAndGetText()` (submits a distinct search query while mocking `500`) and assert via `OrdersPage.tableErrorCell`.
- **Reference Probe**: [scratch/probe-ctmq105-manual.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq105-manual.ts)

---

## 24. Orders Status Column Badges, Parallel-Worker Reusable Master Data & Voided Order Edit Guard (`CTMQ-106`)
- **Symptom / Quirk**:
  1. When querying `GET /api/clients?status=Active`, `GET /api/admin/certifications?status=Active`, etc. to reuse existing master data without seeding fresh entities, the API returns records newest-first (`id DESC`). Under 2-worker parallel Playwright execution, index `[0]` can pick an ephemeral record (e.g., `Api_3862359_CertB`) that a sibling worker's `TestCleanup` deletes mid-test, causing `POST /api/orders` to fail with `400 Certification '...' not found`.
  2. On `/orders`, the `Status` column sits immediately after `Order ID` (column index `1`), and subsequent deployed ticket `CTMQ-111` added `LT Order ID` at column index `2` (total `10` columns), so `Loading…`, `No records found.`, and `Could not load orders. Please try again.` cells render with `colSpan="10"` (`colSpan === headerCount >= 9`).
  3. On `Edit Order #<id>`, both Client (`#order-client`) and Temp (`#order-temp`) render a `Clear` button; clicking a dialog-wide `Clear` without scoping to `#order-temp`'s parent container risks clearing Client instead of Temp.
  4. Because `CTMQ-107` is deployed alongside `CTMQ-106`, `PUT /api/orders/{id}` on a `Voided` order returns `400 {"message":"Voided orders cannot be edited."}` while preserving `status = 'Voided'` in the database.
- **Solution**:
  - In `OrdersPage.getReusableActivePerDiemMasterData()`, sort fetched `clients`, `temps`, `shifts`, `certs`, `specs`, and `pdTypes` by `id ASC` (oldest permanent baseline records first) so parallel-worker transient records (highest IDs) are never chosen.
  - Assert `colSpan` dynamically against `headerCount` (`expect(colSpan).toBe(headerCount)` and `expect(headerCount).toBeGreaterThanOrEqual(9)`) via `OrdersPage.getOrdersTableStateColSpans()`, and resolve the `Status` cell by header index in `OrdersPage.getOrderStatusBadge()`.
  - Use `OrdersPage.clearTemp()` (scoped to `#order-temp`'s container) after `OrdersPage.openEditOrderModalById(orderId)`.
- **Reference Probe**: [scratch/probe-ctmq106-manual.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq106-manual.ts)

---

## 25. Order Modal Status Box & Nested Void Confirmation Dialog (`CTMQ-107`)
- **Symptom / Quirk**:
  1. Clicking **Void Order** inside `Edit Order #<id>` or `Edit Long Term Order #<id>` renders the confirmation modal (`role="dialog"`, `aria-labelledby="void-order-confirm-title"`) **nested inside** the outer `OrderFormModal` (`role="dialog"`, `aria-labelledby="order-form-modal-title"`). Using `page.getByRole('dialog').filter({ hasText: /Confirm Void/i })` triggers a Playwright strict-mode violation matching both the outer and inner dialogs.
  2. In `OrderFormModal`, the saved-order bottom-right bold status box exposes `data-testid="order-status-box"` (`Status: Open` amber, `Status: Filled` emerald, `Status: Voided` red) when `editingOrderId !== null`, and is removed from the DOM in Create mode and after `Save & New` / `Save & Clone`. On a `Voided` order, `Void Order` is removed from the DOM (`count === 0`) and all save/reset/lookup buttons plus form inputs are `disabled`, while `Close` remains enabled.
  3. `OrdersPage.getReusableActiveLongTermMasterData()` previously did not sort fetched active records by `id ASC` (unlike `getReusableActivePerDiemMasterData()`), risking parallel-worker collisions with transient newly-seeded records.
- **Solution**:
  - Target the Void confirmation dialog uniquely via `page.locator('[role="dialog"][aria-labelledby="void-order-confirm-title"]')` (`OrdersPage.voidConfirmDialog`) and the bottom-right status box via `this.modalDialog.getByTestId('order-status-box')` (`OrdersPage.modalStatusBox`).
  - Sort all master arrays by `id ASC` in `OrdersPage.getReusableActiveLongTermMasterData()`.
- **Reference Probe**: [scratch/probe-ctmq107-manual.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq107-manual.ts)

---

## 26. Long Term Order Status Parity & Badge Accessibility Attributes (`CTMQ-108`)
- **Symptom / Quirk**:
  1. Both `/long-term` and `/orders` render compact `O` / `F` / `V` status pills inside `td:nth-child(2) > span` using the exact same shared classes (`rounded-full`, `bg-green-100 text-green-700`, `bg-blue-100 text-blue-700`, `bg-red-100 text-red-700`) and expose **both** `title` and `aria-label` (`Open`, `Filled`, `Voided`). Checking only `title` misses accessibility regressions on `aria-label`.
  2. When testing the nested Void confirmation modal (`role="dialog"`, `aria-labelledby="void-order-confirm-title"`), `page.getByRole('dialog').last().waitFor({ state: 'hidden' })` hangs after closing the confirmation dialog because `.last()` immediately re-resolves to the still-open outer `Edit Long Term Order #<id>` dialog.
- **Solution**:
  - Use `OrdersPage.getOrderStatusBadge(orderId)` and assert both `badge.title` and `badge.ariaLabel` alongside `tagName === 'SPAN'`, `rounded-full`, and color classes (`bgClass`, `textClass`), reusing `ordersData.statusColumn.badges` and `ordersData.longTermList.expectedColumnsWithStatus`.
  - Always scope Void confirmation visibility/hidden waits to `OrdersPage.voidConfirmDialog` (`[role="dialog"][aria-labelledby="void-order-confirm-title"]`) or `page.getByRole('dialog', { name: /Confirm Void/i })`.
- **Reference Probe**: [scratch/probe-ctmq108-manual.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq108-manual.ts)

---

## 27. Edit Long Term Order In-Modal `Orders` View & Deployed `CTMQ-110` Shift Form (`CTMQ-109`)
- **Symptom / Quirk**:
  1. In `Edit Long Term Order #<id>`, the `Orders` button sits immediately right of `Reset Form` for non-voided (`Open` / `Filled`) Long Term Orders only. Switching into the `Orders` view changes `#order-form-modal-title` to `"Orders"`, renders the Back button with exact text `"← Back to Long Term Order #<id>"` (not plain `"Back"`), and renders `"Create a Shift for LT Order #<id>"` as a `<button type="button">` styled as a blue link.
  2. Follow-up ticket `CTMQ-110` is already deployed on staging: clicking `"Create a Shift for LT Order #<id>"` transitions the same `[role="dialog"]` in-place to `"New Order"` (rather than remaining a no-op on `"Orders"`), so clicking `Close` once returns from `"New Order"` back to `"Orders"` and a second `Close` closes the dialog completely.
  3. On initial open or after clicking `← Back to Long Term Order #<id>`, `#order-type` and `#order-shift` `<select>` controls hydrate asynchronously; snapping form values before both are non-empty yields false mismatches on `Back` state-preservation assertions.
- **Solution**:
  - Reuse `OrdersPage.openInModalOrdersView()`, `OrdersPage.clickBackToLongTermOrder(id)` (which waits for `#order-type` and `#order-shift` non-empty values), and `OrdersPage.clickCreateShiftLinkSafely(id)` (which verifies 0 console/page errors & `/long-term` URL stability and closes any in-place `CTMQ-110` `"New Order"` view cleanly back to `"Orders"`).
  - Match the Back button via `OrdersPage.modalBackToLongTermButton` (`/Back to Long Term Order/i`) and `Create a Shift` link via `OrdersPage.getCreateShiftLink(id)`.

---

## 28. Linked Shift Orders (`CTMQ-110`) & `/api/admin/order-types` / `/api/admin/shifts` Pagination & DTO Traps
- **Symptom / Quirk**:
  1. `GET /api/admin/order-types` defaults to `category=PerDiem` when `category` is omitted, and both `/api/admin/order-types?category=LongTerm` and `/api/admin/shifts` paginate at `pageSize=20` sorted alphabetically. Once transient `ApiOT_*` records accumulated past 20 rows, permanent default `"Travel"` (`id=2`, `isDefault=true`) fell onto Page 2, causing `OrdersPage.getReusableActiveLongTermMasterData()` and `seedTestMasterDataViaApi()` to fall back to `ApiOT_*` while the UI correctly selected `"Travel"`.
  2. `GET /api/admin/shifts` returns `Shift` DTOs with `isDefault: boolean` and **no** `status` string field. Filtering shifts with `s.status === 'active'` in `AdminLookupApi.getActiveShiftAndOrderTypes()` always returned `undefined` and caused `apiSeeder` to seed a new `ApiShift_*` (and `ApiOT_*`) on every test run.
  3. Inside the `CTMQ-110` in-modal `Orders` view, the linked table renders **9 columns** (`Order ID`, `Status`, `Client`, `Temp`, `Job Date`, `Shift`, `Certification`, `Specialty`, `Order Type`), whereas the main `/orders` list has evolved to include `LT Order ID`. In Neon PostgreSQL `pg_indexes`, EF Core preserves uppercase `IX_` casing on `orders.long_term_order_id` index names.
- **Solution**:
  - Always pass `page=1&pageSize=100` (and explicit `category=PerDiem` / `category=LongTerm`) when calling `/api/admin/order-types` and `/api/admin/shifts` in `api/AdminLookupApi.ts` and `pages/OrdersPage.ts`, and resolve shifts via `isDefault` (or `!s.status || status === 'active'`).
  - Match `orders.long_term_order_id` indexes case-insensitively (`indexname ILIKE '%long_term_order_id%'`) in strictly read-only SQL `SELECT` audits (`OrdersPage.getLinkedShiftDbSchemaAudit()`).
  - Reuse `OrdersPage.openInModalOrdersViewAndWait()`, `openLinkedNewShiftModal()`, `submitLinkedShiftAndCaptureRequestResponse()`, `closeSubModalBackToOrdersView()`, and `openLinkedShiftEditModalById()`.
- **Reference Probe**: [scratch/probe-ctmq110-manual.ts](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq110-manual.ts)

---

## 29. Accounting SubNav Wrapper Parity, React Router NavLink Commit Race & Staging Evolution (`CTMQ-130`)
- **Symptom / Quirk**:
  1. `AccountingSubNav` (`Timecard`, `Invoicing`) renders inside `<div class="border-b border-slate-200 bg-slate-100">` — the exact same wrapper class used by `AdminSubNav` (`User Manager`), without distinct `<nav aria-label>` attributes. Asserting `expect(adminPage.adminSubNav).toBeHidden()` on `/accounting*` fails because `div.bg-slate-100` matches `AccountingSubNav`.
  2. Calling non-retrying attribute snapshots (`isSubTabActive()` / `isTabActive()`) immediately after `await expect(page).toHaveURL(...)` can race React Router's `<NavLink>` active class commit (`aria-current="page"` / `bg-blue-900 text-white`), yielding intermittent `false` right after navigation.
  3. On shared Render staging, follow-up Accounting stories (`CTMQ-131` Timecard Manager and `CTMQ-135+` Rate/Holiday Groups) are already deployed: `/accounting` card 1 header evolved from `TIMECARDS` to `TIMECARDS AND RATES`, and `/accounting/timecards` renders `Timecard Manager` instead of the initial placeholder text while keeping `← Back to Accounting`.
- **Solution**:
  - Scope `AccountingPage.accountingSubNav` via `page.locator('div.bg-slate-100').filter({ has: page.locator('a[href="/accounting/timecards"]') }).first()`, and assert `AdminSubNav` isolation via `expect(adminPage.userManagerSubTab).toBeHidden()` / `toBeVisible()`.
  - Use web-first auto-retrying assertions (`await expect(tab).toHaveAttribute('aria-current', 'page')` and `await expect(tab).toHaveClass(/bg-blue-900/)`) instead of instant `getAttribute()` snapshots after route transitions.
  - Match the Timecards landing card header with `/^TIMECARDS/i` and verify `/accounting/timecards` heading visibility + `← Back to Accounting` rather than assuming the retired coming-soon placeholder body.
- **Reference Probe**: [scratch/probe-ctmq130-manual.mjs](file:///Users/arunramalingam/Documents/GitHub/ctmq-automation-antigravity/scratch/probe-ctmq130-manual.mjs)

---

## 30. Rate Group Publishing, Async `AssignRateGroupModal`, Shift 3/1 Boundary & Staging UI Evolution (`CTMQ-141`, `CTMQ-142`, `CTMQ-145`, `CTMQ-146`)
- **Symptom / Quirk**:
  1. **Async `AssignRateGroupModal` `<select>` Hydration**: Opening `Add Rate Group` on `/client/:id` initially renders a single placeholder option `"Loading rate groups…"` while `GET /api/accounting/rate-groups` resolves asynchronously. Reading `<option>` values immediately after dialog visibility fails to find newly created Rate Groups.
  2. **Shift 1/2/3 Boundaries (`CTMQ-142` / `CTMQ-144`)**: Staging maps Shift 1 to `08:00–16:00`, Shift 2 to `16:00–00:00`, and Shift 3 to `00:00–08:00`. Consequently, a canonical `8D` Order (`07:00 AM–03:00 PM`) splits into `1h` Shift 3 (`3R`/`3W`) + `7h` Shift 1 (`1R`/`1W`).
  3. **Default `"No Selections"` Specialty Row**: Adding a Certification (e.g., `RN`) on `/accounting/rate-groups/:id` automatically creates a `"No Selections"` row alongside any explicitly added Specialty row (e.g., `ER`), producing two `Edit Rates` buttons under that Certification.
  4. **Staging UI Evolutions Affecting Existing Regression Specs**:
     - `CTMQ-145` intentionally removed `select-none` from `AppShell` so users can copy text across CTMQ.
     - `/client` list table evolved to include a leading `CLIENT ID` column with clickable `<a href="/client/:id">` links (removing `tr[tabindex="0"]`).
     - `CTMQ-141` added `<p class="text-sm font-medium text-red-600">No Rate Group Assigned.</p>` to `/client/:id`, colliding in strict mode with overly broad `p.text-red-600` error-banner selectors.
- **Solution**:
  - In `ClientDetailPage.assignRateGroupViaUi`, wait for the target `<option>` to attach (`assignRateGroupSelect.locator('option', { hasText: rateGroupName }).first().waitFor({ state: 'attached' })`) before reading options or calling `selectOption`.
  - In `RateGroupsPage.editSpecialtyRatesViaUi`, target `.last()` `Edit Rates` button for the newly added Specialty row and use exact accessible input labels (`"${specialty} Reg Pay Week Day Shift 1"`, etc.), populating both Shift 1 and Shift 3 when verifying `8D` (`07:00–15:00`) Timecard calculations.
  - Scope `ClientDetailPage.deleteErrorBanner` strictly to `page.locator('[role="alert"]')`, update `ClientPage.tableRows` to `table tbody tr` containing `a[href^="/client/"]`, and assert `expect(shellClass).not.toContain('select-none')` in `accountingNavigation.spec.ts`.

---

## 31. How to Add New Learnings Here
When you complete RCA on a failed test or discover an application quirk:
1. Provide a clear **Symptom / Quirk** description.
2. Provide the verified **Solution / Workaround** implemented in Page Objects or fixtures.
3. Link the diagnostic script in `scratch/` (e.g. `[scratch/probe-<feature>.ts](file:///...)`).
