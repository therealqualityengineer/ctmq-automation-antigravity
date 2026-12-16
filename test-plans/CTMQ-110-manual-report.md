# Manual QA Verification Report — CTMQ-110

- **Executed At**: 2026-12-16T02:37:56Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon)
- **Overall Verdict**: `PASS`
- **Summary**: 7/7 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Empty state & Pre-fill parity for **Filled** (`#209`) vs **Open** (`#210`) Long Term Orders | PASS | Both LT Orders rendered `"No shifts created for this long term order yet."` below `"Create a Shift for LT Order #<id>"`. Clicking it opened `"New Order"` with `Client`, `Job Date` (`2027-04-10`, `min="2027-04-10"`, `max="2027-04-14"`), `Shift` (`8D`), `Start`/`End` times, `Certification`, `Specialty`, and default `Per Diem` Order Type pre-filled and editable; `Temp` was pre-filled (`Arun Temp1`) for Filled `#209` and blank (`""`) for Open `#210`. | Automate (Bundled Parameterized Open & Filled) |
| TC-02 | Linked Shift Order creation via **Save & Done** (`#482` Filled, `#483` Open), return flow, `FeedbackBanner`, 9-column table, sort `DESC` & isolation | PASS | `POST /api/orders` sent `longTermOrderId: 209` and returned `201` with `status: "Filled"` (`#482`) and `status: "Open"` (`#483`, Temp cleared, `Job Date = End Date`). Modal returned immediately to `"Orders"`, displayed `"Order created successfully."`, listed all 9 columns (`Order ID`, `Status`, `Client`, `Temp`, `Job Date`, `Shift`, `Certification`, `Specialty`, `Order Type`) with `#483` (`O` green badge, `—`) above `#482` (`F` blue badge, `Arun Temp1`). Opening `#210`'s `Orders` view stayed empty (strict isolation). | Automate (Standalone Core E2E) |
| TC-03 | Linked-shift create action controls (`Reset Form`, `Save & New`, `Save & Clone`, `Close (X)`) on `#211` | PASS | `Reset Form` restored modified `Job Date`/`Start Time` back to LT defaults (`2027-04-10`, `07:00`, parent Client intact). `Save & New` created linked `#484` (`longTermOrderId: 211`, `2027-04-12`) and reset form to LT defaults (`2027-04-10`). `Save & Clone` created linked `#485` (`longTermOrderId: 211`, `2027-04-14`) and retained `2027-04-14`. `Close (X)` returned to `"Orders"` and refreshed table showing `#485` then `#484`. | Automate (Standalone Controls Lifecycle) |
| TC-04 | Click-to-edit & **Void Order** from linked Orders table (`#483` on `#209`) | PASS | Clicking `#483` opened `"Edit Order #483"` with `min="2027-04-10"` & `max="2027-04-14"`. Assigning `Arun Temp2` + updating `Job Date` to `2027-04-12` via `Save & Done` returned `PUT 200` with `status: "Filled"`, `longTermOrderId: 209`, returned to `"Orders"` showing `F` badge + `Arun Temp2` + `04/12/2027`. Re-opening `#483` and confirming `Void Order` returned `POST /void 200` (`status: "Voided"`, `longTermOrderId: 209`), and closing refreshed `"Orders"` to red `V` badge. | Automate (Standalone Edit & Void Flow) |
| TC-05 | `Job Date` inclusive boundaries & out-of-range validation (Frontend UI & Backend API on `POST` and `PUT`) | PASS | Inclusive `Start Date` (`2027-04-10`) and `End Date` (`2027-04-14`) succeeded in TC-02/TC-03. Entering `2027-04-09` or `2027-04-15` in linked `"New Order"` blocked save client-side with inline error `"Job Date must be between 04/10/2027 and 04/14/2027 for Long Term Order #210."` (and HTML `min`/`max` validity). `POST /api/orders` and `PUT /api/orders/482` returned `400` with the exact same date-range message. | Automate (Parameterized Loop — UI + API) |
| TC-06 | API business guardrails (`Voided` `#212`, missing `999999999`, immutable `longTermOrderId` on `PUT`) & `[Authorize]` (`401`) | PASS | `POST /api/orders` with Voided `#212` returned `400` (`"Cannot create a shift for a voided long term order."`); missing `999999999` returned `400` (`"Selected long term order was not found."`); `PUT /api/orders/482` passing `longTermOrderId: null` returned `200` with `longTermOrderId: 209` preserved (confirmed via `GET /api/orders/482`); unauthenticated `GET /api/orders?longTermOrderId=209` and `POST /api/orders` both returned `401`. | Automate (Bundled API Guardrails & Auth) |
| TC-07 | Main `/orders` list visibility, standalone order parity (`longTermOrderId: null`) & read-only DB schema integrity | PASS | Linked shift `#482` appeared in main `/orders` search results with `F` badge & full metadata; standalone `POST /api/orders` (`#486`) persisted `longTermOrderId: null`. Read-only `SELECT` via `utils/dbClient.ts` confirmed `orders.long_term_order_id` (`bigint`, `YES`), FK `FK_orders_long_term_orders_long_term_order_id` (`RESTRICT` -> `long_term_orders(id)`), `#482` (`long_term_order_id = 209`), and `#486` (`long_term_order_id = null`). | Automate (Bundled Integration & Read-Only DB Check) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/long-term`, `/orders`
- **Observed Labels & Controls**:
  - In-Modal `Orders` view heading (`#order-form-modal-title`): `"Orders"`, with header metadata `"Long Term Order #<id>"` and date range `"MM/DD/YYYY – MM/DD/YYYY"`.
  - Create Shift link: `getByRole('button', { name: 'Create a Shift for LT Order #<id>' })`.
  - Empty state text: `"No shifts created for this long term order yet."`.
  - Linked Orders table headers (exact 9 columns inside modal): `["Order ID", "Status", "Client", "Temp", "Job Date", "Shift", "Certification", "Specialty", "Order Type"]`.
  - Linked New/Edit Order form heading (`#order-form-modal-title`): `"New Order"` / `"Edit Order #<orderId>"`.
  - Form input IDs (identical to Per Diem modal): `#order-client`, `#order-temp`, `#order-job-date` (`min="YYYY-MM-DD"`, `max="YYYY-MM-DD"`), `#order-type` (`<select>`), `#order-shift` (`<select>`), `#order-start-time`, `#order-end-time`, `#order-certification` (`<button>`), `#order-specialty` (`<button>`).
  - Top Action Bar (linked New Order): `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`, plus `Close` (`aria-label="Close"`).
  - Status badges inside linked table: `O` (`aria-label="Open"`, `bg-green-100 text-green-700`), `F` (`aria-label="Filled"`, `bg-blue-100 text-blue-700`), `V` (`aria-label="Voided"`, `bg-red-100 text-red-700`).
  - Linked Orders API fetch: `GET /api/orders?longTermOrderId=<id>&page=1&pageSize=20`.
- **Exact Validation / Toast Messages**:
  - Success banner after `Save & Done`: `"Order created successfully."`
  - Out-of-range `Job Date` (UI inline + API `400` on `POST` & `PUT`): `"Job Date must be between MM/DD/YYYY and MM/DD/YYYY for Long Term Order #<id>."`
  - Voided LT Order (`POST /api/orders` `400`): `"Cannot create a shift for a voided long term order."`
  - Missing LT Order (`POST /api/orders` `400`): `"Selected long term order was not found."`
- **Timing / DOM Quirks Observed**:
  - Clicking `Close` (`aria-label="Close"`) from linked `"New Order"` or `"Edit Order #<id>"` returns one level up to `"Orders"` (refreshing the table if any shifts were saved); clicking `Close` a second time closes the entire modal.
  - On the main `/orders` page, note that a subsequent ticket has added a `LT Order ID` column between `Status` and `Client` (10 columns on `/orders`), whereas the in-modal linked Orders table has the exact 9 columns defined in `CTMQ-110`.
  - When verifying the DB index via `pg_indexes`, match `indexname ILIKE '%long_term_order_id%'` (EF Core may preserve uppercase `IX_...` identifier casing).
- **Console / Network Health**: Clean — `0` uncaught page errors, `0` `5xx` responses; the only `400`/`401` console entries came exclusively from intentional negative API tests (`TC-05`/`TC-06`).

## 3. Existing Flow Regression Spot-Checks
- `/long-term` Edit modal & `Orders` view toggle (CTMQ-109): PASS — `Orders` button, `← Back to Long Term Order #<id>`, and `Close` all function smoothly.
- `/orders` list search, status badges & standalone order creation (CTMQ-86 / CTMQ-106 / CTMQ-107): PASS — linked and standalone orders coexist cleanly.

## 4. Bugs / Defects Found
- *(None — all 7 verified scenarios passed cleanly on Render staging.)*

## 5. Staging Test Data Cleanup
- Disposable Long Term Orders (`#209`, `#210`, `#211`, `#212`) and linked/standalone Per Diem Orders (`#482`, `#483`, `#484`, `#485`, `#486`) were transitioned to `Voided` via official REST `POST .../void` endpoints (no `DELETE` endpoint exists for Orders/LT Orders; strictly zero direct DB mutations per Rule 0).
