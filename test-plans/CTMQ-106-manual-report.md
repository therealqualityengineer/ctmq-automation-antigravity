# Manual QA Verification Report — CTMQ-106

- **Executed At**: 2026-12-13T06:46:10Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon)
- **Overall Verdict**: `PASS`
- **Summary**: 6/6 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Orders table layout, Status column placement, Open/Filled badge styling & tooltips | PASS | Verified live on `/orders`. `Status` column renders immediately after `Order ID` (col index 1). Note: subsequent deployed ticket `CTMQ-111` added `LT Order ID` right after `Status`, so table has 10 columns (`Order ID`, `Status`, `LT Order ID`, `Client`, `Temp`, `Job Date`, `Shift`, `Certification`, `Specialty`, `Order Type`). `Open` renders `<span title="Open" aria-label="Open" class="... bg-green-100 text-green-700">O</span>`; `Filled` renders `<span title="Filled" aria-label="Filled" class="... bg-blue-100 text-blue-700">F</span>`. Full-width `AppShell` (no sidebar), search, pagination (`Page 1 of 10 (196 total)`), `+ New` button, and no Status filter dropdown verified. | Bundle (UI/Layout + Badge Verification) |
| TC-02 | Automatic Status assignment (`Open` vs. `Filled`) on Create Order (`POST /api/orders` & UI modal) | PASS | Created Open order `#334` without Temp via `+ New` modal -> `POST /api/orders` returned `201` with `status: "Open", tempId: null`, DB row persisted `status = 'Open'`, `/orders` row rendered green `O` (`Open` tooltip). Created Filled order `#335` with Active Temp -> `POST /api/orders` returned `201` with `status: "Filled", tempId: 1`, DB row persisted `status = 'Filled'`, `/orders` row rendered blue `F` (`Filled` tooltip). | Automate (Standalone / Parameterized Loop) |
| TC-03 | Automatic Status synchronization (`Open` ↔ `Filled`) on Edit Order (`PUT /api/orders/{id}` & UI Edit modal) | PASS | Opened Open order `#334` via blue `Order ID` link, assigned Temp, saved (`Save & Done`) -> `PUT /api/orders/334` returned `200` with `status: "Filled", tempId: 1`, DB updated to `'Filled'`, `/orders` badge updated immediately to blue `F` (`Filled` tooltip). Re-opened `#334`, clicked Temp `Clear`, saved -> `PUT /api/orders/334` returned `200` with `status: "Open", tempId: null`, DB updated to `'Open'`, `/orders` badge reverted immediately to green `O` (`Open` tooltip). Non-Temp `jobDate` edit preserved `status: "Open"`. | Automate (Standalone) |
| TC-04 | Voided Order red `V` badge rendering, hover tooltip & status preservation on Edit | PASS | Verified both via controlled `GET /api/orders` payload (`id: 999901, status: "Voided"`) AND live persisted void on Order `#334` (`POST /api/orders/334/void`, deployed via `CTMQ-107`): renders `<span title="Voided" aria-label="Voided" class="... bg-red-100 text-red-700">V</span>`. Attempting `PUT /api/orders/334` with `tempId: 1` returns `400 {"message":"Voided orders cannot be edited."}` and strictly preserves `status = 'Voided'` in DB. | Automate (Standalone — UI Red `V` Badge + API Preservation) |
| TC-05 | Additive DB migration integrity, backfill accuracy, zero data loss & `/long-term` note | PASS | Read-only DB audit confirmed `orders.status` is `character varying(20) NOT NULL` via additive migration `20261212145238_AddStatusToOrdersAndLongTermOrders`. All `196` pre-existing orders preserved with `0` NULLs, `0` invalid statuses, `0` Open/Filled mismatches (`94 Open`, `102 Filled`). Note: `/long-term` now also includes `Status` column due to subsequent deployed tickets `CTMQ-107` & `CTMQ-108` (`10` columns). | Bundle (DB Read-Only Schema & Backfill Integrity Check) |
| TC-06 | Table state rows (`colSpan` matching full table width for Loading, Empty, Error) & `[Authorize]` access control (`401`) | PASS | Verified `Loading…` row, `No records found.` empty row, and `Could not load orders. Please try again.` error row all span the full current table width (`colSpan="10"`, updated from 9 to 10 by `CTMQ-111`). Unauthenticated `GET /api/orders`, `POST /api/orders`, and `PUT /api/orders/334` all returned `401 Unauthorized`, and unauthenticated `/orders` redirected cleanly to `/login`. | Bundle (Table States `colSpan` + `401` Auth Check) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/login`, `/orders`, `/long-term`
- **Observed Table Headers on `/orders` (10 columns — includes `LT Order ID` from deployed `CTMQ-111`)**:
  - `Order ID`, `Status`, `LT Order ID`, `Client`, `Temp`, `Job Date`, `Shift`, `Certification`, `Specialty`, `Order Type`
- **Observed Status Badge DOM & Styling (Column Index 1, i.e., `td:nth-child(2)`)**:
  - Element: `<span>` inside the 2nd `<td>` of each order row
  - Shared base classes: `inline-flex min-w-[1.5rem] items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold`
  - **Open**: text `"O"`, classes include `bg-green-100 text-green-700`, `title="Open"`, `aria-label="Open"`, computed bg `oklch(0.962 0.044 156.743)`, computed color `oklch(0.527 0.154 150.069)`
  - **Filled**: text `"F"`, classes include `bg-blue-100 text-blue-700`, `title="Filled"`, `aria-label="Filled"`, computed bg `oklch(0.932 0.032 255.585)`, computed color `oklch(0.488 0.243 264.376)`
  - **Voided**: text `"V"`, classes include `bg-red-100 text-red-700`, `title="Voided"`, `aria-label="Voided"`, computed bg `oklch(0.936 0.032 17.717)`, computed color `oklch(0.505 0.213 27.518)`
- **Observed Table State Rows (`colSpan="10"`)**:
  - Loading: `Loading…` (`td[colspan="10"]`)
  - Empty: `No records found.` (`td[colspan="10"]`)
  - Error (HTTP 500): `Could not load orders. Please try again.` (`td[colspan="10"]`)
- **Observed OrderDetailDto Fields (`GET`/`POST`/`PUT /api/orders`)**:
  - `id`, `clientId`, `clientName`, `tempId`, `tempName`, `jobDate`, `shiftOptionId`, `shiftName`, `startTime`, `endTime`, `certification`, `specialty`, `orderTypeId`, `orderTypeName`, `longTermOrderId`, `status`, `createdAt`, `updatedAt`
- **Timing / DOM Quirks Observed**:
  - Clicking an Order ID button opens `Edit Order #<id>` and triggers an async `GET /api/orders/{id}` fetch that hydrates the modal; wait for `GET /api/orders/{id}` to resolve before interacting with `#order-temp` or `Clear`.
  - Both Client (`#order-client`) and Temp (`#order-temp`) lookup containers render their own `Clear` button; scope Temp's Clear button strictly to `#order-temp`'s immediate parent `div` (`#order-temp` -> `..` -> `button:has-text("Clear")`) so Client is not accidentally cleared.
  - Because `CTMQ-107` is already deployed on staging, `PUT /api/orders/{id}` on a `Voided` order returns `400 {"message":"Voided orders cannot be edited."}` while preserving `status = 'Voided'` in the DB.
- **Console / Network Health**: Clean during normal user flows (only expected `401` on `/api/auth/me` pre-login, mocked `500` during error-state test, and `404` on non-existent `DELETE /api/orders/{id}` cleanup check).

## 3. Existing Flow Regression Spot-Checks
- `/orders` search bar, pagination (`Page 1 of 10`), `+ New` modal creation, and clickable blue `Order ID` Edit modal: **PASS** — all work smoothly alongside the new `Status` column.
- `/long-term` list page: **PASS** — loads cleanly (10 columns including `Status` from deployed `CTMQ-107`/`CTMQ-108`).

## 4. Bugs / Defects Found
- *(None — all 6 verified scenarios passed on Render staging)*

## 5. Staging Test Data Cleanup
- Created 2 temporary test orders during live verification (`#334` and `#335`).
- Attempted official REST API cleanup (`DELETE /api/orders/334`, `DELETE /api/orders/335`) -> returned `404` (no `DELETE /api/orders/{id}` endpoint exists yet). Per permanent Strictly Read-Only DB Policy (Rule 0), direct database deletion was skipped cleanly. Order `#334` remains soft-marked as `Voided` and `#335` as `Filled`.
