# Manual QA Verification Report — CTMQ-109

- **Executed At**: 2026-12-15T02:07:04Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon)
- **Overall Verdict**: `PASS`
- **Summary**: 6/6 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | `Orders` button placement, in-place `Orders` view & dynamic `Create a Shift for LT Order #<id>` link for `Open` (`#174`) and `Filled` (`#175`) Long Term Orders | PASS | `Orders` button rendered immediately right of `Reset Form` (`x: 1001 > x: 883`, index 6 after index 5) for both `Open` and `Filled`. Clicking `Orders` switched same dialog in-place (`#order-form-modal-title` = `"Orders"`, URL stayed `/long-term`), rendered clickable `<button type="button">` `"Create a Shift for LT Order #<id>"`. Clicking it executed with 0 console/page errors and URL stayed `/long-term` (note: follow-up `CTMQ-110` is already deployed, so clicking opens the linked Shift `"New Order"` form in-place and `Close` returns to `"Orders"`). | Automate (Standalone / Parameterized Open & Filled) |
| TC-02 | In-modal `Back` navigation preserves loaded Long Term Order form state & bottom-right `Status` box | PASS | Back button (`← Back to Long Term Order #175`) cleanly restored heading `"Edit Long Term Order #175"`, 100% of all 8 hydrated form inputs (`#order-client`, `#order-temp`, `#order-start-date`, `#order-end-date`, `#order-type`, `#order-shift`, `#order-start-time`, `#order-end-time`), bottom-right `Status: Filled`, and `Orders` button across repeated toggles. | Automate (Bundled with TC-01/TC-03 Modal Lifecycle) |
| TC-03 | Closing (`X`) from `Orders` view closes modal and resets internal view state | PASS | Clicking `Close` (`aria-label="Close"`) from `"Orders"` view closed the modal cleanly; re-opening `#174` and opening `#175` both initialized on `"Edit Long Term Order #<id>"` with `Orders` button visible (never stale `"Orders"` view). | Automate (Bundled with TC-02 Navigation & Reset) |
| TC-04 | Scoped visibility — `Orders` button absent in `New Long Term Order`, Per Diem `New Order`, and Per Diem `Edit Order #451` | PASS | `Orders` button count was strictly `0` across all 3 out-of-scope contexts (`New Long Term Order`, Per Diem `New Order`, Per Diem `Edit Order #451`). | Bundle / Parameterized Scoped Visibility Test |
| TC-05 | Transitioning Edit Long Term Order (`#177`) to Create mode via `Save & New` and `Save & Clone` hides `Orders` button | PASS | Both `Save & New` and `Save & Clone` transitioned heading to `"New Long Term Order"` and immediately removed `Orders` button (`count = 0`). | Automate (Standalone / Bundled Mode Transitions) |
| TC-06 | Accessibility (`aria-labelledby` & keyboard focusability) + `Voided` Long Term Order hides `Orders` button immediately post-void and on reopen | PASS | `aria-labelledby="order-form-modal-title"` verified in both Edit and Orders views; `Orders`, `← Back to Long Term Order #<id>`, and `Create a Shift for LT Order #<id>` all received keyboard focus. Voiding `#177` via `Void Order` (with in-app confirm dialog) kept modal open as `Status: Voided` and immediately hid `Orders` button (`0`); reopening `#177` and pre-existing Voided `#176` confirmed `Orders` button count = `0`. | Automate (Bundled Voided & A11y Test) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/long-term`, `/orders`
- **Observed Labels & Controls**:
  - Top Action Bar (Edit LT Order, non-voided) button order left-to-right: `Void Order`, `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`, **`Orders`** (`button` with `className` containing `bg-blue-50 ... text-blue-700`, `x: 1001`, immediately right of `Reset Form` at `x: 883`).
  - Modal Heading (`#order-form-modal-title`): `"Edit Long Term Order #<id>"` (Edit form view) $\leftrightarrow$ `"Orders"` (Orders view) $\leftrightarrow$ `"New Long Term Order"` (Create / after Save & New / Save & Clone).
  - Close button: `<button aria-label="Close">` (top-right `X` icon, empty text).
  - Back button in `Orders` view: `<button>` with exact text `"← Back to Long Term Order #<id>"` (match via `getByRole('button', { name: /Back to Long Term Order/i })`).
  - Create Shift link in `Orders` view: `<button type="button">` styled as interactive blue link (`text-blue-600 hover:text-blue-800 hover:underline`) with exact text `"Create a Shift for LT Order #<id>"`.
  - Void confirmation: Uses an **in-app confirmation dialog** (not `window.confirm`); after confirming void, the Edit modal stays open in read-only `Status: Voided` state and immediately hides the `Orders` button.
- **Exact Behavior Note (Deployed Follow-up `CTMQ-110`)**:
  - Because `CTMQ-110` is already deployed on staging, switching to `Orders` view issues `GET /api/orders?longTermOrderId=<id>&page=1&pageSize=20`, and clicking `"Create a Shift for LT Order #<id>"` opens the linked Shift `"New Order"` form in-place (0 console/page errors, URL stays `/long-term`). Clicking `Close` once returns from `"New Order"` to `"Orders"`, and clicking `Close` a second time closes the modal completely.
- **Timing / DOM Quirks Observed**:
  - When opening `Edit Long Term Order #<id>`, `#order-type` and `#order-shift` `<select>` elements hydrate asynchronously after lookup fetches complete. Wait for non-empty `#order-type` / `#order-shift` values (or `networkidle` + value check) before capturing pre-toggle form snapshots for `Back` state-preservation assertions.
- **Console / Network Health**: Clean — `0` console errors, `0` uncaught page errors, `0` unexpected `4xx`/`5xx` API responses across all 6 scenarios.

## 3. Existing Flow Regression Spot-Checks
- `/long-term` Table Layout (CTMQ-105 / CTMQ-108): PASS — All 10 columns intact (`LONG TERM ORDER ID`, `STATUS`, `CLIENT`, `TEMP`, `JOB START DATE`, `JOB END DATE`, `SHIFT`, `CERTIFICATION`, `SPECIALTY`, `ORDER TYPE`).
- Edit Long Term Order Top Bar (CTMQ-97 / CTMQ-107): PASS — `Void Order`, `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form` all present and functional alongside `Orders`.

## 4. Bugs / Defects Found
- *(None — all 6 verified scenarios passed cleanly on Render staging.)*

## 5. Staging Test Data Cleanup
- Reused existing staging Long Term Orders (`#174` Open, `#175` Filled, `#176` Voided) and existing Per Diem Order (`#451`) for read-only verification.
- Created 1 disposable Open Long Term Order (`#177`) via `POST /api/long-term-orders` for `Save & New`, `Save & Clone`, and live `Void Order` verification (transitioned to `Voided` in TC-06). Long Term Orders do not expose a `DELETE` REST API endpoint (`DELETE` out of scope per Rule 0 — no direct DB deletes performed).
