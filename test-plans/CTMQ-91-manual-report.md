# Manual QA Verification Report — CTMQ-91

- **Executed At**: 2026-12-08T15:54:00Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon)
- **Overall Verdict**: `PASS`
- **Summary**: 10/10 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Actions column, row Delete buttons, `stopPropagation()` (no Edit modal), empty-state `colSpan` across all 5 views | PASS | All 5 views (`Shifts` 6 cols, `Order Types / Per Diem` 5 cols, `Order Types / Long Term` 6 cols, `Status Options / Client` 5 cols, `Status Options / Temp` 5 cols) show rightmost `Actions` header, `Delete` button on every row, 1 delete modal on click (Edit modal not opened), and matching empty-state `colSpan` (`6/5/6/5/5`). | Bundle (UI/Visibility & `colSpan`) |
| TC-02 | `ConfirmDeleteModal` prompt text, dismissal paths (Cancel, `×`, Escape, backdrop), and in-flight `Deleting…` disabled state | PASS | Modal headings: `Delete Shift`, `Delete Order Type`, `Delete Status Option`. Prompt: `Are you sure you want to delete "<Name>"? This can't be undone.`. All 4 dismissal paths (`Cancel`, `aria-label="Close"`, `Escape`, backdrop click) close modal with 0 `DELETE` calls. During delayed `DELETE`, all 3 modal buttons disable and confirm button reads `Deleting…`. | Automate (Standalone) |
| TC-03 | Delete unlinked Shift -> `200 OK`, green banner, removed from UI & DB | PASS | `DELETE /api/admin/shifts/{id}` returned `200 OK` `{ "message": "Shift deleted successfully." }`; modal closed; green `FeedbackBanner` displayed `Shift deleted successfully.`; row removed from table and `0` rows remaining in `shift_options`. | Parameterized Loop (Happy-Path Delete) |
| TC-04 | Delete unlinked Order Types (Per Diem & Long Term tabs) -> `200 OK`, green banner, removed | PASS | Both Per Diem and Long Term deletions returned `200 OK` `{ "message": "Order type deleted successfully." }`; modal closed; green `FeedbackBanner` showed `Order type deleted successfully.`; `0` rows remaining in `order_types`. | Parameterized Loop (Happy-Path Delete) |
| TC-05 | Delete unlinked Status Options (Client & Temp tabs) -> `200 OK`, green banner, removed | PASS | Both Client and Temp deletions returned `200 OK` `{ "message": "Status option deleted successfully." }`; modal closed; green `FeedbackBanner` showed `Status option deleted successfully.`; `0` rows remaining in `status_options`. | Parameterized Loop (Happy-Path Delete) |
| TC-06 | Shift link-protection (`409 Conflict`) when referenced by Orders and/or Long Term Orders | PASS | Deleting linked Shift `'8D'` returned `409 Conflict` `{ "message": "Shift '8D' is already linked to existing Orders and Long Term Orders and cannot be deleted." }`; modal closed; red `FeedbackBanner` rendered exact message; Shift preserved in DB. | Parameterized Loop (409 Link Protection) |
| TC-07 | Order Type link-protection (`409 Conflict`) when referenced by Orders and/or Long Term Orders | PASS | Deleting linked Per Diem Order Type `'Per Diem'` returned `409 Conflict` (`Order Type 'Per Diem' is already linked to existing Orders and cannot be deleted.`); linked Long Term Order Type `'Travel'` returned `409 Conflict` (`Order Type 'Travel' is already linked to existing Long Term Orders and cannot be deleted.`); modal closed; red `FeedbackBanner` rendered exact message; records preserved. | Parameterized Loop (409 Link Protection) |
| TC-08 | Status Option link-protection (`409 Conflict`) for Client & Temp + cross-entity independence | PASS | Linked Client `'Active'` -> `409` (`Status Option 'Active' is already linked to existing Clients and cannot be deleted.`); linked Temp `'Active'` -> `409` (`Status Option 'Active' is already linked to existing Temps and cannot be deleted.`). Cross-entity test (`MQC_38207` on both tabs with Client assigned): Client option `409`, same-name Temp option `200 OK`, then deleting Client freed Client option to delete `200 OK`. | Parameterized Loop + Cross-Entity Isolation |
| TC-09 | API auth/not-found/error handling (`401`, `404`, UI `500` banner, UI `401` redirect) | PASS | Unauthenticated `DELETE` returned `401` on all 3 endpoints; nonexistent ID `999999999` returned `404` (`Shift option not found.`, `Order type not found.`, `Status option not found.`). Mocked UI `500` closed modal and displayed error in `FeedbackBanner`; mocked UI `401` redirected immediately to `/login`. | Parameterized Loop (API & Error Handling) |
| TC-10 | Pagination step-back when deleting sole remaining item on page > 1 | PASS | Observed `pageSize=20` on `/admin/shifts` (`items`, `page`, `pageSize`, `totalCount`). Deleting the sole item on Page 2 automatically issued `GET /api/admin/shifts?page=1&pageSize=20`, rendering `Page 1 of 1 (20 total)` with all 20 Page 1 rows and no empty Page 2. | Automate (Standalone Edge) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/admin/shifts`, `/admin/order-types`, `/admin/status-options`
- **Observed Table Headers & Column Counts**:
  - `/admin/shifts` (6 cols): `#`, `Shift Name`, `Start Time`, `End Time`, `Default Shift`, `Actions` — empty state: `No shift options found.` (`colspan="6"`)
  - `/admin/order-types` — `Per Diem` tab (5 cols): `#`, `Order Type Name`, `Status`, `Order Form Default`, `Actions` — empty state: `No order types found.` (`colspan="5"`)
  - `/admin/order-types` — `Long Term` tab (6 cols): `#`, `Order Type Name`, `Shift Order Type Default`, `Status`, `LT Order Form Default`, `Actions` — empty state: `No order types found.` (`colspan="6"`)
  - `/admin/status-options` — `Client` & `Temp` tabs (5 cols): `#`, `Status Name`, `Status Description`, `Currently Active`, `Actions` — empty state: `No status options found.` (`colspan="5"`)
- **Observed Labels & Controls**:
  - Row Delete button: `row.getByRole('button', { name: 'Delete', exact: true })` (red-bordered outline button)
  - Row Name button (triggers Edit modal): first button inside row (`text-blue-600`) — NOTE: on Order Types, the row name `"Per Diem"` is a `<button>`, so tab selectors MUST be scoped to `role="tab"` or non-table tab buttons!
  - `ConfirmDeleteModal` (`[role="dialog"]`):
    - Headings: `"Delete Shift"`, `"Delete Order Type"`, `"Delete Status Option"`
    - Prompt: `Are you sure you want to delete "<Name>"? This can't be undone.`
    - Buttons: Close icon (`button[aria-label="Close"]`), `Cancel`, `Delete` (switches to disabled `Deleting…` while in flight)
  - FeedbackBanner: `[role="status"]` (green success) / `[role="alert"]` (red error)
- **Exact API & Banner Messages**:
  - `200 OK`: `"Shift deleted successfully."`, `"Order type deleted successfully."`, `"Status option deleted successfully."`
  - `404 Not Found`: `"Shift option not found."`, `"Order type not found."`, `"Status option not found."`
  - `409 Conflict`:
    - `"Shift '<Name>' is already linked to existing Orders and Long Term Orders and cannot be deleted."`
    - `"Order Type '<Name>' is already linked to existing Orders and cannot be deleted."`
    - `"Order Type '<Name>' is already linked to existing Long Term Orders and cannot be deleted."`
    - `"Status Option '<Name>' is already linked to existing Clients and cannot be deleted."`
    - `"Status Option '<Name>' is already linked to existing Temps and cannot be deleted."`
- **Timing / DOM Quirks Observed**:
  - Search filtering on Admin lookup tables executes on `Search` button click or `Enter` key press (not on keystroke alone).
  - Default `pageSize` on Admin lookup tables is `20`, and API list response JSON uses `{ items, page, pageSize, totalCount }`.
  - Client `status` field has a max length of 16 characters (`StringLength(16)`), and creating a Client via `POST /api/clients` requires valid `fullName`, `address`, `city`, `county`, `state`, `zip` (matching `zip_counties`), `phone`, `email`, and `status`.
- **Console / Network Health**: Clean — only expected `401`/`404`/`409` and intentionally mocked `500`/`401` responses from negative tests.

## 3. Existing Flow Regression Spot-Checks
- Row-click Edit modal (`Edit Shift Option`, `Edit Order Type`, `Edit Status Option`) across all 5 views: **PASS** — clicking row cells/name outside the Delete button continues to open the Edit modal cleanly.

## 4. Bugs / Defects Found
- *(None — all 10 verified scenarios and regression checks passed live on Render staging.)*

## 5. Staging Test Data Cleanup
- All ephemeral `ManualQA_*` records created during verification (`ManualQA_Shift_*`, `ManualQA_OT_PD_*`, `ManualQA_OT_LT_*`, `ManualQA_SO_C_*`, `ManualQA_SO_T_*`, `ManualQA_Cross_*`, `MQC_*`, and `ManualQA_Client_*`) were permanently deleted via UI or official REST `DELETE` endpoints (`200 OK`). Zero leftover test records remain on staging.
