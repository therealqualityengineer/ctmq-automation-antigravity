# Manual QA Verification Report — CTMQ-90

- **Executed At**: 2026-12-07T12:55:49Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon)
- **Overall Verdict**: `PASS`
- **Summary**: 7/7 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Temp Create transitions to View mode and supports immediate Edit, Cancel, Update & Delete | PASS | `/temp/new` (`Add Temp`, `Save`/`Cancel` only) -> `POST /api/temps` (`201`) -> `/temp/110` (`View Temp`, `role="status"` `"Temp created successfully."`, 17/17 fields disabled, `Edit`/`Delete` only) -> `Edit` (`Edit Temp`, `Save`/`Cancel` only, `Delete` hidden, 17 enabled) -> `Cancel` (reverts & View mode) -> `Edit`+`Save` (`PUT` `200`, `"Temp saved successfully."`) -> `Delete` modal (`DELETE` `200`, redirects `/temp`). | Automate (Standalone) |
| TC-02 | Client Create transitions to View mode and supports immediate Edit, Cancel, Update & Delete | PASS | `/client/new` (`Add Client`, `Save`/`Cancel` only) -> `POST /api/clients` (`201`) -> `/client/104` (`View Client`, `role="status"` `"Client created successfully."`, 8/8 fields disabled, `Edit`/`Delete` only) -> `Edit` (`Edit Client`, `Save`/`Cancel` only, `Delete` hidden, 8 enabled) -> `Cancel` (reverts & View mode) -> `Edit`+`Save` (`PUT` `200`, `"Client saved successfully."`) -> `Delete` modal (`DELETE` `200`, redirects `/client`). | Automate (Standalone) |
| TC-03 | Existing Temp & Client View/Edit mode button visibility parity | PASS | Existing `/temp/1` (`View Temp` -> `Edit Temp` -> `View Temp`) and `/client/1` (`View Client` -> `Edit Client` -> `View Client`) strictly show `Edit`/`Delete` in View mode (all fields disabled) and `Save`/`Cancel` only in Edit mode (`Delete` hidden, all fields enabled). | Bundle / Parameterized Loop |
| TC-04 | Temp Create validation and API error keep form in Create mode | PASS | Empty submit on `/temp/new` shows 10 required errors and stays on `/temp/new` with editable fields and `Save`/`Cancel` only. Duplicate email triggers `409 Conflict` with inline `<p class="mt-1 text-xs text-red-700">That email address is already in use.</p>`, stays on `/temp/new`, preserves entered values, keeps fields editable and `Save`/`Cancel` only. | Bundle / Parameterized Loop |
| TC-05 | Client Create validation and API error keep form in Create mode | PASS | Empty submit on `/client/new` stays on `/client/new` with editable fields and `Save`/`Cancel` only. Duplicate email triggers `409 Conflict` with inline `<p class="mt-1 text-xs text-red-700">That email address is already in use.</p>`, stays on `/client/new`, preserves entered values, keeps fields editable and `Save`/`Cancel` only. | Bundle / Parameterized Loop |
| TC-06 | Page refresh on transitioned `/temp/:id` and `/client/:id` clears one-shot creation banner | PASS | Reloading `/temp/111` and `/client/105` after Create transition preserves read-only View mode (`Edit`/`Delete` only, all fields disabled) and clears the one-shot `"Temp created successfully."` / `"Client created successfully."` banner. | Bundle / Parameterized Loop |
| TC-07 | Browser Back/Forward navigation after Create transition does not replay stale banner | PASS | From `/temp` -> `/temp/new` -> `/temp/112` (and `/client` -> `/client/new` -> `/client/106`), Back navigates cleanly to `/temp` (`/client`) (`replace: true`), and Forward returns to `/temp/112` (`/client/106`) in read-only View mode (`Edit`/`Delete` only) without re-displaying the stale creation banner. | Bundle / Parameterized Loop |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/temp`, `/temp/new`, `/temp/:id`, `/client`, `/client/new`, `/client/:id`
- **Observed Headings**:
  - Temp: `"Add Temp"` (Create), `"View Temp"` (View), `"Edit Temp"` (Edit)
  - Client: `"Add Client"` (Create), `"View Client"` (View), `"Edit Client"` (Edit)
- **Observed Buttons & Action Bar Rules**:
  - Create & Edit modes: exact buttons `"Save"`, `"Cancel"` (`"Delete"` and `"Edit"` are not rendered)
  - View mode: exact buttons `"Edit"`, `"Delete"` (`"Save"` and `"Cancel"` are not rendered)
  - Delete Modal (`[role="dialog"]`): title `"Delete Temp"` / `"Delete Client"`, text `"Are you sure? This can't be undone."`, buttons `"Cancel"`, `"Delete"`
- **Exact Validation / Toast Messages**:
  - Temp Create Success (`[role="status"]`): `"Temp created successfully."`
  - Temp Update Success (`[role="status"]`): `"Temp saved successfully."`
  - Client Create Success (`[role="status"]`): `"Client created successfully."`
  - Client Update Success (`[role="status"]`): `"Client saved successfully."`
  - Duplicate Email Error (`409` on both Temp & Client): inline `<p class="mt-1 text-xs text-red-700">That email address is already in use.</p>` (does not use `role="alert"`)
- **Field Disabled Counts**:
  - Temp form: 17 visible inputs/selects/radios — View mode has all 17 disabled (`0` enabled); Edit mode has all 17 enabled.
  - Client form: 8 visible inputs/selects — View mode has all 8 disabled (`0` enabled); Edit & Create have all 8 enabled.
- **Timing / DOM Quirks Observed**:
  - Direct navigation to `/temp/:id` or `/client/:id` renders an async loading state before `h1` (`View Temp` / `View Client`) and inputs appear — wait for the View heading or `Edit` button before inspecting fields.
  - Post-create navigation uses `replace: true` so browser Back returns cleanly to the list page (`/temp` or `/client`) rather than `/new`, and Forward returns to `/:id` with router state cleared (no stale creation banner).
- **Console / Network Health**: Clean (zero `5xx` errors; only expected `401` on `/login` pre-auth check and intentional `409` duplicate email negative checks).

## 3. Existing Flow Regression Spot-Checks
- Existing Temp View/Edit/Cancel (`/temp/1`): PASS — View mode read-only with `Edit`/`Delete`; Edit mode shows only `Save`/`Cancel` (`Delete` hidden); Cancel restores View mode.
- Existing Client View/Edit/Cancel (`/client/1`): PASS — View mode read-only with `Edit`/`Delete`; Edit mode shows only `Save`/`Cancel` (`Delete` hidden); Cancel restores View mode.

## 4. Bugs / Defects Found
- *(None — all 7 verified scenarios passed live on Render staging)*

## 5. Staging Test Data Cleanup
- Temp `#110` (`ManualQA_First_T1_*`): Deleted via UI Delete modal (`DELETE /api/temps/110` -> HTTP 200)
- Client `#104` (`ManualQA_Client_C2_*`): Deleted via UI Delete modal (`DELETE /api/clients/104` -> HTTP 200)
- Temp `#111`, `#112`: Deleted via API (`DELETE /api/temps/{id}` -> HTTP 200)
- Client `#105`, `#106`: Deleted via API (`DELETE /api/clients/{id}` -> HTTP 200)
- Confirmed zero persistent `ManualQA_*` records left on Render staging.
