# Manual QA Verification Report — CTMQ-107

- **Executed At**: 2026-12-13T07:20:54Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon)
- **Overall Verdict**: `PASS`
- **Summary**: 6/6 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Automatic Status (`Open` vs. `Filled`) on Create & Edit for Long Term Orders (and Per Diem parity) | PASS | Created Open LT Order `#117` (`POST /api/long-term-orders` -> `201`, `status: "Open"`, `tempId: null`, DB `'Open'`, green `O` badge) and Filled LT Order `#118` (`201`, `status: "Filled"`, `tempId: 1`, DB `'Filled'`, blue `F` badge). Edited `#117` to assign Temp -> `200`, `status: "Filled"`, DB `'Filled'`, blue `F`; cleared Temp -> `200`, `status: "Open"`, DB `'Open'`, green `O`. | Automate (Standalone / Parameterized Loop) |
| TC-02 | Bottom-right bold Status Box visibility in Edit mode & hiding in Create / `Save & New` / `Save & Clone` transitions (Per Diem & Long Term) | PASS | Verified on both `/orders` and `/long-term`: `[data-testid="order-status-box"]` is absent in Create mode (`New Order`, `New Long Term Order`); rendered bold (`font-weight: 700`) in bottom-right footer on Edit mode (`Status: Open` amber, `Status: Filled` emerald, never `"Open Order"`); immediately hidden when transitioning from Edit to Create via `Save & New` or `Save & Clone`. | Automate (Consolidated Flow) |
| TC-03 | Void Order workflow with Confirmation Cancel & Confirm (Per Diem & Long Term) | PASS | Verified on both LT `#117` and Per Diem `#393`: clicking `Void Order` opens confirmation dialog (`Cancel` / `Void Order`); clicking `Cancel` preserves `Open` in modal & DB; confirming calls `POST /api/long-term-orders/{id}/void` or `POST /api/orders/{id}/void` (`200`, `status: "Voided"`), updates `[data-testid="order-status-box"]` to bold red `Status: Voided`, shows `role="status"` FeedbackBanner (`"Long term order #117 voided successfully."` / `"Order #393 voided successfully."`), persists `'Voided'` in DB, and refreshes list row to red `V` badge (`Voided`). | Automate (Standalone / Parameterized Loop) |
| TC-04 | Voided Order UI read-only lockout & backend `400` protections on Edit and Re-Void (Per Diem & Long Term) | PASS | Re-opening Voided LT `#117` and PD `#393` shows bold `Status: Voided`, disables `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`, Search/Browse/Clear, Certification/Specialty triggers, and all form inputs; hides `Void Order`; keeps `Close` enabled & working. `PUT` returns `400 {"message":"Voided orders cannot be edited."}` for both; re-void `POST .../void` returns `400 {"message":"Order is already voided."}` (PD) and `400 {"message":"Long term order is already voided."}` (LT). | Automate (Consolidated Flow) |
| TC-05 | `Status` column, full-width `colSpan` table states, and case-insensitive status search (`/orders` & `/long-term`) | PASS | `/long-term` displays 10 columns with `Status` right after `Long Term Order ID` (`O`/`F`/`V` pills with hover tooltips) and `colSpan="10"` across `Loading…`, `No records found.`, and `Could not load long term orders. Please try again.`. Search placeholders updated on both pages to include `or status`. Searching `Open`, `filled`, and `VOIDED` matches orders case-insensitively on both `/orders` and `/long-term` (UI + API). | Bundle (Table States `colSpan` + Parameterized Status Search) |
| TC-06 | `[Authorize]` (`401`), nonexistent order (`404`), and non-destructive DB migration & backfill integrity | PASS | Unauthenticated `POST /api/orders/{id}/void`, `POST /api/long-term-orders/{id}/void`, `GET/POST/PUT /api/long-term-orders` all returned `401`. Authenticated void on `99999999` returned `404` (`"Order not found."` / `"Long term order not found."`). Read-only DB audit confirmed `0` NULLs, `0` invalid values, and `0` Open/Filled mismatches across `257` `orders` rows (`121 Open`, `132 Filled`, `4 Voided`) and `115` `long_term_orders` rows (`51 Open`, `63 Filled`, `1 Voided`). | Bundle (Auth `401` + `404` + Read-Only DB Audit) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/login`, `/orders`, `/long-term`
- **Bottom-Right Bold Status Box (`OrderFormModal`)**:
  - Locator: `[data-testid="order-status-box"]` inside footer `<div class="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3">`
  - Exact text & styling (`font-bold`, computed `fontWeight: "700"`):
    - `Open`: `"Status: Open"`, `border-amber-300 bg-amber-50 text-amber-800`
    - `Filled`: `"Status: Filled"`, `border-emerald-300 bg-emerald-50 text-emerald-800`
    - `Voided`: `"Status: Voided"`, `border-red-300 bg-red-50 text-red-700`
  - Not rendered (`count === 0`) when creating a new order or after transitioning from Edit -> Create via `Save & New` / `Save & Clone`.
- **Void Order Button & Confirmation Dialog**:
  - Trigger button in Edit modal (when non-voided): `getByRole('button', { name: 'Void Order', exact: true })` (absent/hidden when order is `Voided`).
  - Confirmation modal: renders as a nested/second `[role="dialog"]` (`page.getByRole('dialog').last()`), title `"Confirm Void Order"` / `"Confirm Void Long term order"`, body `"Are you sure you want to void ...? Voided orders cannot be edited and this action can't be undone."`, buttons `Cancel` and `Void Order` (`bg-red-600`).
  - Success `FeedbackBanner` (`[role="status"]`):
    - Per Diem: `"Order #<id> voided successfully."`
    - Long Term: `"Long term order #<id> voided successfully."`
- **Voided Order Read-Only Controls**:
  - All 4 save/reset buttons (`Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`), Client/Temp `Search`/`Browse`/`Clear`, Certification/Specialty dropdown buttons, and all `<input>`/`<select>` fields are `disabled`.
  - `Void Order` button is hidden.
  - `Close` button (`aria-label="Close"`) stays enabled and closes the modal cleanly.
- **List Table Columns, Search Placeholders & State Rows**:
  - `/long-term` headers (`10`): `Long Term Order ID`, `Status`, `Client`, `Temp`, `Job Start Date`, `Job End Date`, `Shift`, `Certification`, `Specialty`, `Order Type`.
  - `/long-term` search placeholder: `"Search by Long Term Order ID, client, temp, certification, specialty, or status"`.
  - `/orders` headers (`10`, includes `LT Order ID` from `CTMQ-111`): `Order ID`, `Status`, `LT Order ID`, `Client`, `Temp`, `Job Date`, `Shift`, `Certification`, `Specialty`, `Order Type`.
  - `/orders` search placeholder: `"Search by Order ID, LT Order ID, client, temp, certification, specialty, or status"`.
  - Status badges in col index `1` (`td:nth-child(2)`): green `O` (`title="Open"`, `bg-green-100 text-green-700`), blue `F` (`title="Filled"`, `bg-blue-100 text-blue-700`), red `V` (`title="Voided"`, `bg-red-100 text-red-700`).
  - `/long-term` state rows (`colSpan="10"`): `Loading…`, `No records found.`, `Could not load long term orders. Please try again.`.
- **Exact API Error Messages**:
  - `PUT /api/orders/{id}` or `PUT /api/long-term-orders/{id}` on Voided -> `400` `{ message: "Voided orders cannot be edited." }`
  - `POST /api/orders/{id}/void` on Voided -> `400` `{ message: "Order is already voided." }`
  - `POST /api/long-term-orders/{id}/void` on Voided -> `400` `{ message: "Long term order is already voided." }`
  - `POST /api/orders/99999999/void` -> `404` `{ message: "Order not found." }`
  - `POST /api/long-term-orders/99999999/void` -> `404` `{ message: "Long term order not found." }`
- **Timing / DOM Quirks Observed**:
  - Clicking an Order ID / Long Term Order ID opens the Edit modal and triggers an async `GET /api/.../{id}` hydration; wait for that `GET` response before asserting status box text or clicking `Void Order` / `Save & New` / `Save & Clone`.
  - Void confirmation renders as a second `[role="dialog"]` over the Edit modal; always scope confirm-modal actions (`Cancel`, `Void Order`) to the confirmation dialog (`page.getByRole('dialog').last()` or filtered by `/Confirm Void/i`).
- **Console / Network Health**: Clean during all normal flows (only expected `401`, `400`, `404`, and mocked `500` during negative test scenarios).

## 3. Existing Flow Regression Spot-Checks
- `/orders` table layout (10 columns including `Status` and `LT Order ID`), `+ New` modal, clickable blue `Order ID` Edit modal, `Save & New`, and `Save & Clone`: **PASS**.
- `/long-term` table layout (10 columns including `Status`), `+ New` modal, clickable blue `Long Term Order ID` Edit modal, `Save & New`, and `Save & Clone`: **PASS**.

## 4. Bugs / Defects Found
- *(None — all 6 verified scenarios passed 100% on Render staging)*

## 5. Staging Test Data Cleanup
- Created 2 temporary Long Term orders (`#117` soft-voided via official `POST /api/long-term-orders/117/void`, `#118` Filled) and 2 temporary Per Diem orders (`#393` soft-voided via official `POST /api/orders/393/void`, `#394` Filled).
- Confirmed `DELETE /api/orders/{id}` and `DELETE /api/long-term-orders/{id}` return `404` (permanent delete is explicitly out of scope for `CTMQ-107`). Per permanent Strictly Read-Only DB Policy (Rule 0), direct database deletion was skipped cleanly.
