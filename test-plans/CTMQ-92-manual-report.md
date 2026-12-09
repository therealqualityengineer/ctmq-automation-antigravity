# Manual QA Verification Report — CTMQ-92

- **Executed At**: 2026-12-09T05:08:53Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon PostgreSQL)
- **Overall Verdict**: `PASS`
- **Summary**: 8/8 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Actions column, per-row Delete buttons, `stopPropagation()` (no Edit modal), and `colspan="4"` empty state on `/admin/certifications` & `/admin/specialties` | PASS | Verified 4 headers (`Certification Name`, `Mapped Specialties`, `Status`, `Actions` and `Specialty Name`, `Certification Mapping`, `Status`, `Actions`), 20/20 row Delete buttons, clicking Delete opens only `ConfirmDeleteModal`, unmatched search renders `<td colspan="4">` (`No certifications found.` / `No specialties found.`). | Bundle (UI / Parameterized Loop) |
| TC-02 | `ConfirmDeleteModal` prompt wording, all 4 dismissal paths (Cancel, `×`, Escape, backdrop click), and in-flight `Deleting…` disabled state | PASS | Prompt matches `Are you sure you want to delete "<Name>"? This can't be undone.`; all 4 dismissal paths close modal with `0` `DELETE` requests; in-flight button text changes to `Deleting…` with both confirm & Cancel buttons disabled. | Automate (Standalone) |
| TC-03 | Delete unlinked Certification (`200 OK`), green `FeedbackBanner`, DB removal, and reciprocal `Specialty.CertificationMapping` cleanup | PASS | `DELETE /api/admin/certifications/{id}` returned `200 OK` (`Certification deleted successfully.`), green banner rendered, row removed from UI & DB (`0` rows), mapped Specialty's `Certification Mapping` changed from `ManualQA_Cert3_915428` to `-` (`null` in DB). | Bundle / Parameterized Loop (with TC-04) |
| TC-04 | Delete unlinked Specialty (`200 OK`), green `FeedbackBanner`, DB removal, and reciprocal `Certification.MappedSpecialties` cleanup | PASS | `DELETE /api/admin/specialties/{id}` returned `200 OK` (`Specialty deleted successfully.`), green banner rendered, row removed from UI & DB (`0` rows), mapped Certification's `Mapped Specialties` changed from `ManualQA_Spec4_915428` to `-` (`null` in DB). | Bundle / Parameterized Loop (with TC-03) |
| TC-05 | Certification link protection (`409 Conflict`) when referenced by Temps, Orders, and/or Long Term Orders | PASS | Deleting linked `RN` (`id=1`, linked to Temps, Orders, and Long Term Orders) returned `409 Conflict` with `"Certification 'RN' is already linked to existing Temps, Orders, and Long Term Orders and cannot be deleted."`; modal closed; red `FeedbackBanner` (`role="alert"`) visible in viewport; record intact in UI & DB. | Bundle / Parameterized Loop (with TC-06) |
| TC-06 | Specialty link protection (`409 Conflict`) when referenced by Temps, Orders, and/or Long Term Orders | PASS | Deleting linked `ER` (`id=1`, linked to Temps, Orders, and Long Term Orders) returned `409 Conflict` with `"Specialty 'ER' is already linked to existing Temps, Orders, and Long Term Orders and cannot be deleted."`; modal closed; red `FeedbackBanner` (`role="alert"`) visible in viewport; record intact in UI & DB. | Bundle / Parameterized Loop (with TC-05) |
| TC-07 | API `401` (unauthenticated), `404` (nonexistent ID `999999999`), UI `500` error banner, and UI `401` redirect to `/login` across both endpoints | PASS | Unauthenticated `DELETE` returned `401` on both endpoints; nonexistent ID `999999999` returned `404` (`Certification not found.` / `Specialty not found.`); UI rendered red error banner on `500` and redirected to `/login` on `401`. | Bundle / Parameterized Loop |
| TC-08 | Pagination step-back when deleting the sole remaining record on page > 1 | PASS | Verified on `/admin/certifications`: navigated from `Page 1 of 2 (21 total)` to `Page 2 of 2 (21 total)`, deleted the sole record on page 2, modal closed and table stepped back automatically to `Page 1 of 1 (20 total)` showing 20 rows. | Automate (Standalone) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/admin/certifications`, `/admin/specialties`
- **Table Headers (4 columns — NOTE: existing specs expecting 3 columns must be checked & updated!)**:
  - `/admin/certifications`: `["Certification Name", "Mapped Specialties", "Status", "Actions"]`
  - `/admin/specialties`: `["Specialty Name", "Certification Mapping", "Status", "Actions"]`
  - Empty state messages (`colspan="4"`): `"No certifications found."`, `"No specialties found."`
- **Observed Labels & Controls**:
  - Per-row Delete button: `<button>` with visible text `"Delete"` (no `aria-label`, classes `rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 ...`)
  - `ConfirmDeleteModal` (`[role="dialog"]`):
    - Headings: `"Delete Certification"` / `"Delete Specialty"`
    - Prompt body: `Are you sure you want to delete "<Name>"? This can't be undone.`
    - Close button: `button[aria-label="Close"]`
    - Cancel button: `getByRole('button', { name: /^Cancel$/i })`
    - Confirm button: `getByRole('button', { name: /^Delete$/i })` -> transitions to `"Deleting…"` (Unicode ellipsis `…`) while disabled during in-flight request.
- **Exact Validation / Toast / API Messages**:
  - Success (`200 OK`, `[role="status"]`, `.bg-green-50.text-green-700`):
    - Certifications: `"Certification deleted successfully."`
    - Specialties: `"Specialty deleted successfully."`
  - Conflict (`409 Conflict`, `[role="alert"]`, `.bg-red-50.text-red-700`):
    - Certifications: `"Certification '<Name>' is already linked to existing Temps, Orders, and Long Term Orders and cannot be deleted."` (lists only matched linked entity types)
    - Specialties: `"Specialty '<Name>' is already linked to existing Temps, Orders, and Long Term Orders and cannot be deleted."`
  - Not Found (`404`): `"Certification not found."`, `"Specialty not found."`
- **Staging Linked Reference Entities (Read-Only Verified)**:
  - Certifications: `RN` (`id=1`, Temps + Orders + Long Term Orders), `OrdQA_3416080_CertB` (`id=120`, Orders only)
  - Specialties: `ER` (`id=1`, Temps + Orders + Long Term Orders), `OrdQA_3416080_SpecB` (`id=70`, Orders only)
- **Pagination Metadata**:
  - `GET /api/admin/certifications?page=1&pageSize=20` returns `{ items, page, pageSize, totalCount }` (live staging: 45 certifications, 43 specialties).
  - Footer text format: `Page X of Y (N total)`.
- **Timing / DOM Quirks Observed**:
  - Column index `nth(1)` (second `<td>`) holds `Mapped Specialties` / `Certification Mapping`; `nth(2)` holds `Status`; `nth(3)` holds the `Delete` button.
  - Backdrop click at viewport coordinates `(10, 10)` cleanly dismisses `ConfirmDeleteModal`.
- **Console / Network Health**: Clean (zero unexpected `5xx` or console errors; only expected `401`/`409` responses during negative test steps).

## 3. Existing Flow Regression Spot-Checks
- Clicking a Certification row body (outside Delete button): **PASS** — opens `Edit Certification` modal cleanly.
- Clicking a Specialty row body (outside Delete button): **PASS** — opens `Edit Specialty` modal cleanly.

## 4. Bugs / Defects Found
- *(None — all 8 scenarios passed live on Render staging)*

## 5. Staging Test Data Cleanup
- Deleted `ManualQA_Cert_Flight_800571` (`id=462`) via UI during TC-02
- Deleted `ManualQA_Cert3_800571` (`id=463`) & `ManualQA_Cert3_915428` via UI during TC-03; deleted `ManualQA_Spec3_800571` (`id=339`) & `ManualQA_Spec3_915428` via `DELETE /api/admin/specialties/{id}`
- Deleted `ManualQA_Spec4_800571` (`id=340`) & `ManualQA_Spec4_915428` via UI during TC-04; deleted `ManualQA_Cert4_800571` (`id=464`) & `ManualQA_Cert4_915428` via `DELETE /api/admin/certifications/{id}`
- Post-run read-only DB audit (`SELECT id, name FROM certifications/specialties WHERE name LIKE 'ManualQA_%'`): **0 remaining records**.
