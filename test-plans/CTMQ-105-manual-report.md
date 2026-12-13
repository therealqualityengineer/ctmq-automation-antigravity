# Manual QA Verification Report — CTMQ-105

- **Executed At**: 2026-12-13T05:35:00Z
- **Environment**: `https://ctmq-7r5p.onrender.com` (Render + Neon PostgreSQL `neondb`)
- **Overall Verdict**: `PASS`
- **Summary**: 8/8 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Long Term Orders list layout, columns, `MM/DD/YYYY` dates, unassigned Temp (`—`), clickable blue ID links & descending sort (`id DESC`) | PASS | `/long-term` renders full-width `AppShell` (`aside` count = `0`), centered `New` button (`bg-blue-600`), `<h1>Long Term Orders</h1>` (`text-xl font-semibold text-slate-900`), search bar (`Search by Long Term Order ID, client, temp, certification, specialty, or status` — extended by deployed CTMQ-107/108 + `Search` button), responsive table with all 9 CTMQ-105 columns in exact relative order plus `Status` (`O`/`F`/`V`) added by CTMQ-107/108 (`['Long Term Order ID', 'Status', 'Client', 'Temp', 'Job Start Date', 'Job End Date', 'Shift', 'Certification', 'Specialty', 'Order Type']`), and pagination footer `Page 1 of 2 (32 total)`. `Job Start Date` and `Job End Date` format as `MM/DD/YYYY` (`12/23/2026`, `01/02/2027`), unassigned Temp renders `—`, Shift renders `8D (07:00 AM - 03:00 PM)`, and Long Term Order IDs render as clickable blue `<button>` links (`text-blue-600`, `oklch(0.546 0.245 262.881)`) sorted strictly `id DESC`. | Bundle (UI Layout, Columns, Formats, Blue Link & Sort Order) |
| TC-02 | Auto-refresh & Page 1 reset after creating Long Term orders via `+ New` (`Save & Done`, `Save & New`, `Save & Clone`) | PASS | **Save & Done** created order `#36`, closed modal, displayed `"Long term order created successfully."`, and placed `#36` at row 1 immediately without reload. Creating `#37` via **Save & New** and `#38` via **Save & Clone** then closing modal refreshed `/long-term` with `[38, 37, 36]` at top in strictly descending ID order. | Bundle with TC-01 (or Standalone) |
| TC-03 | Clickable blue Long Term Order ID opens pre-filled `Edit Long Term Order #<id>` modal with `Reset Form`, `Save & Done`, `Save & New`, and `Save & Clone` | PASS | Clicking `#38` triggered `GET /api/long-term-orders/38` (`200 OK`) and opened `<h2>Edit Long Term Order #38</h2>` with all 10 form fields pre-filled and single top action bar (`Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`, `Close` count = `1` each). **Reset Form** reverted `End Date` back to `'2026-12-29'`. **Save & Done** sent `PUT /api/long-term-orders/38` (`200 OK`), closed modal, displayed `"Long term order #38 updated successfully."`, preserved total count (`35 === 35`), and updated row `#38` in-place to `12/30/2026`. **Save & New** updated `End Date` to `2026-12-31` (`200 OK`), showed `"Long term order #38 updated successfully. Ready for next order."`, transitioned title to `"New Long Term Order"`, cleared fields, and restored default `LongTerm` Order Type (`Travel`, id `2`). **Save & Clone** updated `End Date` to `2027-01-02` (`200 OK`), showed `"Long term order #38 updated successfully. Form values retained for cloning."`, transitioned title to `"New Long Term Order"`, and retained Client & `2027-01-02`. | Automate (Standalone) |
| TC-04 | Edit Long Term Order validation parity (`End Date < Start Date`, missing required fields, and `PUT /api/long-term-orders/{id}` `400 Bad Request` rules) | PASS | Setting `End Date` (`2026-12-20`) < `Start Date` (`2026-12-23`) in edit modal blocked submission and displayed `"End Date must be on or after Start Date."`. Direct `PUT /api/long-term-orders/38` returned `400 Bad Request` for: (a) `endDate < startDate` (`"End Date must be on or after Start Date."`), (b) `PerDiem` orderTypeId (`"Selected order type must be an active Long Term order type."`), and (c) unmapped/non-existent specialty (`"Specialty 'NonExistentSpecXYZ' not found."`). | Parameterized Loop (Edit UI + API Validation Parity) |
| TC-05 | Case-insensitive Search across Long Term Order ID, Client, Temp (`First`, `Last`, `First Last`, `Last, First`), Certification, and Specialty + Page 1 reset + Clear Search | PASS | All 8 search queries passed case-insensitively with `id DESC` preserved: ID exact (`36`), Client lowercase (`barbehavior_4835936_actclient`), Cert lowercase (`barbehavior_4872164_certb`), Specialty uppercase (`BARBEHAVIOR_4872164_SPECB`), Temp First (`arun`), Temp Last (`TEMP1`), Temp First Last (`arun temp1`), and Temp Last, First (`TEMP1, ARUN`). Searching from Page 2 reset footer to `Page 1 of 1 (10 total)`. Clearing search and submitting restored `Page 1 of 2 (35 total)`. | Parameterized Loop (5-Field + 4 Temp Format Search Matrix) |
| TC-06 | Pagination at 20 items per page, footer count accuracy (`Page X of Y (N total)`), and `Previous`/`Next` boundary disabled states | PASS | With 35 total orders: Page 1 rendered 20 rows, `Page 1 of 2 (35 total)`, `Previous` disabled (`true`), `Next` enabled (`false`). Clicking `Next` loaded Page 2 with 15 rows, `Page 2 of 2 (35 total)`, `Previous` enabled (`false`), `Next` disabled (`true`), strictly descending with zero overlap (`min(P1) > max(P2)`). Clicking `Previous` returned to identical Page 1 with `Previous` disabled. | Bundle with TC-05 (Pagination + Page 2 -> Page 1 Search Reset) |
| TC-07 | Loading (`Loading…`), Empty (`No records found.`), `500` API error handling, and `401 Unauthorized` redirect to `/login` | PASS | Non-matching search rendered `"No records found."`. Delayed `GET /api/long-term-orders` rendered `"Loading…"`. Simulated `500` on `GET /api/long-term-orders` rendered `<td colspan="10" class="px-4 py-6 text-center text-red-700">Could not load long term orders. Please try again.</td>`. Simulated `401` on `GET /api/long-term-orders` redirected cleanly to `/login`. | Bundle (UI States: Loading, Empty, 500 Error & 401 Redirect) |
| TC-08 | Backend API authorization (`401`), missing ID (`404`), query parameter boundary clamping (`page`/`pageSize`, trimmed/special-char search), and zero data loss | PASS | Unauthenticated `GET /api/long-term-orders`, `GET /api/long-term-orders/1`, and `PUT /api/long-term-orders/1` all returned `401`. Authenticated `GET` and `PUT` for ID `999999999` both returned `404` with `{ message: "Long term order not found." }`. Query clamping verified: `page=0 -> 1`, `page=-5 -> 1`, `pageSize=0 -> 1`, `pageSize=-1 -> 1`, `pageSize=500 -> 100`. Whitespace-padded search trimmed and matched (`200 OK`); special chars `O'Connor & Co. #123` returned `200 OK`. Zero data loss confirmed across all 9 DB tables via strictly read-only `SELECT COUNT(*)`. | Parameterized Loop (API Auth, 404 & Boundary Clamping Matrix) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/long-term`, `/orders`, `/login`
- **Observed Labels, IDs & Controls (`/long-term`)**:
  - Heading: `h1` (`"Long Term Orders"`, `class="text-xl font-semibold text-slate-900"`)
  - Create Trigger: `getByRole('button', { name: 'New', exact: true })` (`bg-blue-600`)
  - Search Input: `getByPlaceholder('Search by Long Term Order ID, client, temp, certification, specialty, or status')` (note: `"or status"` added by deployed CTMQ-107/108)
  - Search Submit Button: `getByRole('button', { name: 'Search', exact: true })`
  - Exact Column Headers (10 — includes `Status` at index 1 added by deployed CTMQ-107/108):
    `['Long Term Order ID', 'Status', 'Client', 'Temp', 'Job Start Date', 'Job End Date', 'Shift', 'Certification', 'Specialty', 'Order Type']`
    - Relative column indices: `0: Long Term Order ID`, `1: Status`, `2: Client`, `3: Temp`, `4: Job Start Date`, `5: Job End Date`, `6: Shift`, `7: Certification`, `8: Specialty`, `9: Order Type`.
  - Long Term Order ID Clickable Blue Link (in `td:first-child`): `<button type="button" class="cursor-pointer font-medium text-blue-600 hover:text-blue-800 hover:underline focus:outline-none focus-visible:underline">{id}</button>` (computed color `oklch(0.546 0.245 262.881)`)
  - Unassigned Temp Cell Text: `"—"` (em-dash `\u2014`)
  - Date Cell Format (`Job Start Date` & `Job End Date`): `MM/DD/YYYY` (e.g., `"12/23/2026"`, `"01/02/2027"`)
  - Shift Cell Format: `"{shiftName} ({startTime} - {endTime})"` (e.g., `"8D (07:00 AM - 03:00 PM)"`)
  - Pagination Footer Text: `"Page X of Y (N total)"`
  - Pagination Buttons: `getByRole('button', { name: 'Previous', exact: true })`, `getByRole('button', { name: 'Next', exact: true })`
- **Observed Labels & Controls (Edit Long Term Order Modal)**:
  - Dialog: `getByRole('dialog')` with heading `<h2>Edit Long Term Order #{id}</h2>`
  - Single top action bar buttons (count = 1 each): `"Save & Done"`, `"Save & New"`, `"Save & Clone"`, `"Reset Form"`, plus Close `dialog.locator('button[aria-label="Close"]')` (plus `"Void Order"` from CTMQ-107)
  - Form controls: `#order-client`, `#order-temp`, `#order-start-date`, `#order-end-date`, `#order-type`, `#order-shift`, `#order-start-time`, `#order-end-time`, `#order-certification` (custom button + `[role="listbox"]`), `#order-specialty` (custom button + `[role="listbox"]`)
- **Exact Validation / Status / Error Messages**:
  - Create Save & Done banner: `"Long term order created successfully."`
  - Edit Save & Done banner: `"Long term order #{id} updated successfully."`
  - Edit Save & New inline banner: `"Long term order #{id} updated successfully. Ready for next order."` (modal heading transitions to `"New Long Term Order"`)
  - Edit Save & Clone inline banner: `"Long term order #{id} updated successfully. Form values retained for cloning."` (modal heading transitions to `"New Long Term Order"`)
  - Invalid date range (UI & API): `"End Date must be on or after Start Date."`
  - Non-LongTerm order type (API): `"Selected order type must be an active Long Term order type."`
  - Not found `404` (API): `{ "message": "Long term order not found." }`
  - Empty table state: `"No records found."`
  - Loading table state: `"Loading…"`
  - `500` API error table cell (`td.text-red-700`, **no** `role="alert"`): `"Could not load long term orders. Please try again."`
- **Timing / DOM Quirks Observed**:
  - **CRITICAL Edit Modal Hydration Quirk**: Opening `Edit Long Term Order #<id>` renders initial row values immediately AND asynchronously fetches `GET /api/long-term-orders/{id}` + Admin lookups. Always wait for `GET /api/long-term-orders/{id}` to resolve before modifying `#order-end-date` or other fields — otherwise the resolving `GET` response will overwrite early edits!
  - **500 Error State Trigger**: Clicking `Search` with an unchanged query (`""` while already on page 1 with `submittedSearch === ""`) does not trigger a new `GET /api/long-term-orders` request; trigger `500` via fresh navigation (`/long-term`) or submitting a changed search query.
  - **Deployed Sibling Features (`CTMQ-107` / `CTMQ-108`)**: Staging already includes the `Status` column (index `1`) and `"or status"` search placeholder from `CTMQ-107`/`CTMQ-108`. Assertions in `CTMQ-105` specs should use header-name/column-aware helpers or verify all 9 CTMQ-105 columns appear in exact relative order (and accommodate the `Status` column) so specs stay resilient and accurate against staging.
- **Console / Network Health**: Clean across all normal flows — zero unexpected `5xx` errors (only intentional `400`/`401`/`404` negative API tests and simulated `500`/`401` UI tests).

## 3. Existing Flow Regression Spot-Checks
- `/orders` Edit Order Modal: PASS — clicked blue Order ID `#291`, opened `<h2>Edit Order #291</h2>` cleanly, and closed without errors.

## 4. Bugs / Defects Found
- *(None — all 8 scenarios and regression checks passed live on Render + Neon staging)*

## 5. Staging Test Data Cleanup
- Reused existing Active staging master data (`Client`, `Temp`, `Shift`, `Certification`, `Specialty`, `LongTerm` Order Type) — created **0** standalone Clients/Temps/Certifications/Specialties.
- Created 3 Long Term orders (`#36`, `#37`, `#38`) via UI during `TC-02` (and edited `#38` in-place during `TC-03`). Because deleting Long Term orders is explicitly Out of Scope for CTMQ-105 and Rule 0 permanently forbids direct DB deletes, those 3 rows remain cleanly in `long_term_orders` (`32 -> 35` rows), while all 8 other tables remained strictly unchanged (`orders: 154, clients: 82, temps: 61, certifications: 46, specialties: 44, shift_options: 1, order_types: 13, users: 2`).
