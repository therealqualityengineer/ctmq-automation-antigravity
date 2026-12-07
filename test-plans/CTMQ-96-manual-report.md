# Manual QA Verification Report — CTMQ-96

- **Executed At**: 2026-12-07T07:50:00Z
- **Environment**: `https://ctmq-7r5p.onrender.com` (Render + Neon PostgreSQL `neondb`)
- **Overall Verdict**: `PASS`
- **Summary**: 7/7 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Orders list layout, columns, clickable blue Order ID links, descending sort order & unassigned Temp display | PASS | `/orders` renders full-width `AppShell` layout (`aside` count = `0`), centered `New` button (`bg-blue-600`), `<h1>Orders</h1>` (`text-xl font-semibold text-slate-900`), search form (`Search by Order ID, client, temp, certification, or specialty` + `Search`), `overflow-x-auto` table with exact 8 headers (`Order ID`, `Client`, `Temp`, `Job Date`, `Shift`, `Certification`, `Specialty`, `Order Type`), and pagination footer (`Page X of Y (N total)` + `Previous`/`Next`). Order IDs render as clickable blue `<button type="button">` (`text-blue-600`, `oklch(0.546 0.245 262.881)`), sorted strictly `id DESC` (`89, 88, 29, 28, 27`). Unassigned orders render `—` in `Temp` column; Shift renders `8D (07:00 AM - 03:00 PM)`; Job Date renders `MM/DD/YYYY`. | Bundle (UI Layout, Columns, Blue Link Styling & Sort Order) |
| TC-02 | Auto-refresh Orders list after creating orders via Save & Done, Save & New, and Save & Clone | PASS | **Save & Done** closes modal, displays `Order created successfully.`, and immediately places new order (`#90`) at row 1 without reload. Creating orders via **Save & New** (`#91`) and **Save & Clone** (`#92`) then closing modal via `Close` immediately refreshes `/orders` with `[92, 91, 90]` at top in descending order. | Automate (Standalone) |
| TC-03 | Clickable blue Order ID link opens pre-filled editable Order popup and persists edits in-place | PASS | Clicking blue Order ID button `#90` opens shared Order dialog titled `Edit Order #90` with all 9 fields pre-filled and enabled (`allEditable: true`), single top action bar (`Save & Done`, `Save & New`, `Save & Clone`, `Reset Form` count = `1` each + `Close`). **Reset Form** reverts unsaved changes back to the original order values. **Save & Done** calls `PUT /api/orders/90` (`200 OK`), displays `Order #90 updated successfully.`, updates row in-place (`totalBeforeEdit = 8 === totalAfterEdit = 8`, no duplicate), and persists on re-open. Closing without saving discards unsaved edits. Unassigned order `#89` opens `Edit Order #89` with `#order-temp === ""`. **Save & Clone** (`PUT /api/orders/90` -> `Order #90 updated successfully. Form values retained for cloning.`) and **Save & New** (`PUT /api/orders/90` -> `Order #90 updated successfully. Ready for next order.`) both transition modal title to `New Order`. | Automate (Standalone) |
| TC-04 | Case-insensitive Search across Order ID, Client, Temp, Certification, Specialty + Clear Search + Page 1 reset | PASS | All 8 search checks passed case-insensitively with `id DESC` order preserved: Order ID exact (`89`), Order ID partial, Client lowercase (`betahospital`), Temp First (`zara3222`), Temp Last (`QUINCY3222`), Temp Full (`zara3222 quincy3222`), Certification (`cert3222`), Specialty (`SPEC3222`). Searching while on Page 2 reset pagination to `Page 1 of 1 (2 total)`. Clearing search and submitting restored `Page 1 of 2 (22 total)`. | Parameterized Loop (5-Field Search Matrix + Page 1 Reset & Clear) |
| TC-05 | Pagination at 20 items per page, footer count accuracy, and Previous/Next boundary states | PASS | With 22 total orders: Page 1 rendered 20 rows, `Page 1 of 2 (22 total)`, `Previous` disabled (`true`), `Next` enabled (`false`). Clicking `Next` loaded Page 2 with 2 rows, `Page 2 of 2 (22 total)`, `Previous` enabled (`false`), `Next` disabled (`true`), strictly descending with zero cross-page duplicates (`min(P1) > max(P2)`). Clicking `Previous` returned to identical Page 1 with `Previous` disabled. | Automate (Standalone) |
| TC-06 | Loading, Empty (`No records found.`), API failure error state, and `401 Unauthorized` redirect | PASS | Non-matching search rendered `No records found.` inside table. Delayed `GET /api/orders` rendered `Loading…`. Simulated `500` on `GET /api/orders` rendered `<td class="px-4 py-6 text-center text-red-700">Could not load orders. Please try again.</td>`. Simulated `401` on `GET /api/orders` redirected cleanly to `/login`. | Bundle (UI States: Loading, Empty, 500 Error & 401 Redirect) |
| TC-07 | Backend `GET /api/orders` auth guard (`401`), query parameter boundary clamping, and zero data loss | PASS | Unauthenticated `GET /api/orders` returned `401`. Authenticated default returned `{ page: 1, pageSize: 20, totalCount }`. Boundary params clamped cleanly: `page=0 -> 1`, `page=-5 -> 1`, `pageSize=0 -> 1`, `pageSize=-1 -> 1`, `pageSize=500 -> 100`. Whitespace-padded search trimmed and matched (`200 OK`); special chars `O'Connor & Co. #123` returned `200 OK` empty list (note: literal SQLi `' OR 1=1 --` is blocked at Render/Cloudflare WAF edge with `403` — zero `500`s). Baseline and post-cleanup DB counts identical across all 8 tables. | Parameterized Loop (API Auth & Boundary Clamping Matrix) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/orders`, `/temp`, `/client`, `/long-term`, `/login`
- **Observed Labels, IDs & Controls (`/orders`)**:
  - Heading: `h1` (`"Orders"`, `class="text-xl font-semibold text-slate-900"`)
  - Create Trigger: `getByRole('button', { name: 'New', exact: true })` (`bg-blue-600`)
  - Search Input: `getByPlaceholder('Search by Order ID, client, temp, certification, or specialty')`
  - Search Submit Button: `getByRole('button', { name: 'Search', exact: true })`
  - Table Wrapper: `div.overflow-x-auto`
  - Exact Column Headers (8): `['Order ID', 'Client', 'Temp', 'Job Date', 'Shift', 'Certification', 'Specialty', 'Order Type']`
  - Order ID Clickable Blue Link (in `td:first-child`): `<button type="button" class="cursor-pointer font-medium text-blue-600 hover:text-blue-800 hover:underline focus:outline-none focus-visible:underline">{id}</button>` (computed color `oklch(0.546 0.245 262.881)` = blue)
  - Unassigned Temp Cell Text: `"—"` (em-dash `\u2014`)
  - Job Date Cell Format: `MM/DD/YYYY` (e.g., `"12/19/2026"`)
  - Shift Cell Format: `"{shiftName} ({startTime} - {endTime})"` (e.g., `"8D (07:00 AM - 03:00 PM)"`)
  - Pagination Footer Text: `"Page X of Y (N total)"`
  - Pagination Buttons: `getByRole('button', { name: 'Previous', exact: true })`, `getByRole('button', { name: 'Next', exact: true })`
- **Observed Labels & Controls (Edit Order Modal)**:
  - Dialog: `getByRole('dialog')` with heading `<h2>Edit Order #{id}</h2>`
  - Single top action bar buttons (count = 1 each): `"Save & Done"`, `"Save & New"`, `"Save & Clone"`, `"Reset Form"`, plus Close `dialog.locator('button[aria-label="Close"]')`
  - Form controls (all enabled & pre-filled): `#order-client`, `#order-temp`, `#order-job-date`, `#order-shift`, `#order-start-time`, `#order-end-time`, `#order-certification`, `#order-specialty`, `#order-type`
- **Exact Validation / Status / Error Messages**:
  - Create Save & Done banner: `"Order created successfully."`
  - Edit Save & Done banner: `"Order #{id} updated successfully."`
  - Edit Save & Clone in-modal banner: `"Order #{id} updated successfully. Form values retained for cloning."` (modal title switches to `"New Order"`)
  - Edit Save & New in-modal banner: `"Order #{id} updated successfully. Ready for next order."` (modal title switches to `"New Order"` and form clears)
  - Empty table state: `"No records found."`
  - Loading table state: `"Loading…"`
  - `500` API error table cell (`td.text-red-700`, **no** `role="alert"`): `"Could not load orders. Please try again."`
- **API Request / Response Shapes**:
  - `GET /api/orders?search=&page=1&pageSize=20`: returns `{ items: OrderDetail[], totalCount: number, page: number, pageSize: number }` ordered by `id DESC`
  - `OrderDetail` item fields: `{ id, clientId, clientName, tempId, tempName, jobDate ("YYYY-MM-DD"), shiftOptionId, shiftName, startTime ("07:00 AM"), endTime ("03:00 PM"), certification, specialty, orderTypeId, orderTypeName, createdAt, updatedAt }`
  - `PUT /api/orders/:id`: returns `200 OK` with updated `OrderDetail` (same `id`, updated `updatedAt`)
- **Timing / DOM Quirks Observed**:
  - On initial `/orders` navigation, `table tbody tr` briefly renders a single `"Loading…"` row before `GET /api/orders` resolves; wait for `table tbody tr td:first-child button` (or `No records found.`) rather than generic `table tbody tr`.
  - When opening **Edit Order `#ID`**, `OrderFormModal` asynchronously hydrates form fields/master dropdowns — wait until `#order-job-date` and `#order-shift` have non-empty pre-filled values before typing edits, otherwise hydration can overwrite early edits!
  - `500` error state renders inside a table cell (`<td class="px-4 py-6 text-center text-red-700">Could not load orders. Please try again.</td>`) rather than a top `[role="alert"]` banner.
  - Render/Cloudflare WAF blocks literal SQLi query strings like `' OR 1=1 --` with `403 Forbidden` at the edge; test special-character safety using non-WAF strings such as `O'Connor & Co. #123` (returns `200 OK`).
- **Console / Network Health**: Clean across all normal flows — zero unexpected `5xx` errors (only intentional simulated `500`/`401` in TC-06 and expected unauthenticated `401` in TC-07).

## 3. Existing Flow Regression Spot-Checks
- `/temp`: PASS — loaded `https://ctmq-7r5p.onrender.com/temp` with `h1 = "Temp"`.
- `/client`: PASS — loaded `https://ctmq-7r5p.onrender.com/client` with `h1 = "Client"`.
- `/long-term`: PASS — loaded `https://ctmq-7r5p.onrender.com/long-term` with `h1 = "Long Term"` (unaffected per Out of Scope).

## 4. Bugs / Defects Found
- *(None — all 7 scenarios including the Scope Update interactive Edit Order modal passed cleanly on Render + Neon staging)*

## 5. Staging Test Data Cleanup
- Deleted all 19 seeded/UI-created `orders` rows (`88..106`) from Neon PostgreSQL (`DELETE FROM orders WHERE id = ANY($1::bigint[])`) and deleted all temporary `ManualQA_*` entities via REST APIs (`2` Clients, `1` Temp, `1` Specialty, `1` Certification).
- Post-cleanup Neon DB counts match baseline identically: `orders: 3, clients: 1, temps: 3, certifications: 1, specialties: 1, shift_options: 1, order_types: 2, users: 1`.
