# Manual QA Verification Report — CTMQ-87

- **Executed At**: 2026-12-09T06:05:20Z
- **Environment**: `https://ctmq-7r5p.onrender.com` (Render + Neon PostgreSQL `neondb`)
- **Overall Verdict**: `PASS`
- **Summary**: 7/7 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | New Long Term Order modal shell, single top action bar (per CTMQ-97), 9 mandatory red asterisks, Start/End Date fields & excluded legacy controls | PASS | Verified live on `/long-term`: `New` button opens `New Long Term Order` dialog (`3` direct children: Header, Top Action Bar, Scrollable Body; count `=== 1` each for `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`; `Close` button present; all 9 mandatory labels have red `*`, `Temp Name` has none; `#order-start-date` & `#order-end-date` present; zero excluded legacy terms found). | Bundle (UI / Layout / Asterisks / Excluded Fields) |
| TC-02 | Active-only Client & Temp Name lookups (Browse, Search, Enter, Select, No matches & Clear) | PASS | Verified live: Client & Temp `Browse` show Active records only (seeded Inactive Client `#483` excluded); partial text + `Enter` / `Search` returns matches and populates `#order-client` / `#order-temp`; `Clear` empties inputs; inactive/unmatched search displays `"No matches found."`. | Automate (Consolidated Lookup Test) |
| TC-03 | Dynamic master integrations: Start/End Dates, Shift auto-fill Start/End times, Active Certification -> mapped Active Specialty cascade & Active LongTerm Type default | PASS | Verified live: `#order-type` shows only Active `LongTerm` types (`Travel`, `id: 2`, `isDefault: true` pre-selected; zero `PerDiem`/`Hidden` leaked); `#order-start-date` & `#order-end-date` are `type="date"` accepting keyboard entry; selecting Shift `8D` (`07:00 AM`–`03:00 PM`) auto-filled `07:00` & `15:00`; `#order-certification` listed Active certs only and switching Cert A -> Cert B cleared unmapped Specialty. | Automate (Standalone Dynamic Master Data Test) |
| TC-04 | Save & Done persists filled (with Active Temp & overridden times) and open/unfilled (`temp_id = NULL`, same-day boundary `End Date === Start Date`) Long Term orders | PASS | Verified live: Filled order (`id: 9`, overridden `08:15`/`16:45`, `2026-12-20`–`2026-12-27`) returned `201`, closed modal, displayed `"Long term order created successfully."`, and read-only Neon DB check confirmed `client_id = 355`, `temp_id = 1`, `start_time = 08:15:00`, `end_time = 16:45:00`. Open/unfilled same-day order (`id: 10`, `2026-12-22`–`2026-12-22`, no Temp) returned `201`, closed modal, and DB confirmed `temp_id = NULL`. | Automate (Standalone Save & Done + DB Check) |
| TC-05 | Save & New, Save & Clone, and Reset Form workflows & state transitions | PASS | Verified live: `Save & New` (`id: 11`) returned `201`, kept modal open, showed `"Long term order created successfully. Ready for next order."`, reset fields & restored default Type (`2`). `Save & Clone` (`id: 12`) returned `201`, kept modal open, showed `"Long term order created successfully. Form values retained for cloning."`, retained all 9 fields, and adjusted `End Date` + `Save & Done` persisted distinct `id: 13`. `Reset Form` sent `0` POSTs, cleared fields/alerts, restored default Type, and kept modal open. | Automate (Consolidated Save & New / Save & Clone / Reset Form Test) |
| TC-06 | Frontend validation: empty mandatory submission, `End Date < Start Date` rejection, Close dismissal & submit button recovery | PASS | Verified live: Empty submit blocked with alert `"Client is required."` + 8 inline errors (`Client`, `Start Date`, `End Date`, `Shift`, `Start Time`, `End Time`, `Certification`, `Specialty`), buttons remained enabled. `End Date < Start Date` (`2026-12-20` / `2026-12-19`) blocked client-side with `0` POSTs and alert/inline `"End Date must be on or after Start Date."`, buttons recovered cleanly. `Close` dismissed modal with `0` POSTs. | Bundle (Validation & Recovery Test) |
| TC-07 | Backend `POST /api/long-term-orders` auth guard (`401`), validation rejection matrix (`400`) & additive `long_term_orders` DB table integrity | PASS | Verified live: Unauthenticated `POST /api/long-term-orders` returned `401`. All 9 authenticated negative cases (missing fields, `endDate < startDate`, nonexistent Client, invalid Shift, invalid time, inactive Client, unmapped Cert+Spec, inactive Cert, `PerDiem` Order Type) returned `400` with clean JSON `{ "message": "..." }` and zero `500`s. Read-only `information_schema.columns` verified all 13 `long_term_orders` columns and intact core table row counts (`users: 2`, `temps: 53`, `clients: 73`, `orders: 147`, `certifications: 45`, `specialties: 43`, `shift_options: 1`, `order_types: 9`). | Automate (Parameterized API & Read-Only DB Integrity Test) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/login`, `/long-term`, `/orders`
- **Observed Labels & Controls (`New Long Term Order` Modal)**:
  - Launch button on `/long-term`: `button` with accessible name `"New"`
  - Modal heading: `"New Long Term Order"` inside `[role="dialog"]`
  - Single Top Action Bar (per **CTMQ-97**, count `=== 1` each): `"Save & Done"`, `"Save & New"`, `"Save & Clone"`, `"Reset Form"`, plus `button[aria-label="Close"]`
  - Form Controls:
    - `#order-client` (`input[type="text"]`, placeholder `"Type client name and press Enter..."`, followed by `Search`, `Browse`, `Clear` buttons and `ul > li > button` results)
    - `#order-temp` (`input[type="text"]`, placeholder `"Optional — type temp name and press Enter..."`, followed by `Search`, `Browse`, `Clear` buttons and `ul > li > button` results)
    - `#order-start-date` (`input[type="date"]`)
    - `#order-end-date` (`input[type="date"]`)
    - `#order-type` (`<select>`, Active `LongTerm` types only)
    - `#order-shift` (`<select>`, Admin Shifts)
    - `#order-start-time` (`input[type="time"]`, 24h value e.g. `"07:00"`)
    - `#order-end-time` (`input[type="time"]`, 24h value e.g. `"15:00"`)
    - `#order-certification` (custom searchable dropdown `<button>`, initially `"Select Certification"`; selected button text contains `"<CertName>\n×"`)
    - `#order-specialty` (custom searchable dropdown `<button>`, initially `"Select Certification first"`; selected button text contains `"<SpecName>\n×"`)
- **Exact Validation / Toast Messages**:
  - Save & Done (page banner): `"Long term order created successfully."`
  - Save & New (in-modal banner): `"Long term order created successfully. Ready for next order."`
  - Save & Clone (in-modal banner): `"Long term order created successfully. Form values retained for cloning."`
  - Empty form alert banner: `"Client is required."`
  - Empty inline errors (8): `"Client is required."`, `"Start Date is required."`, `"End Date is required."`, `"Shift is required."`, `"Start Time is required."`, `"End Time is required."`, `"Certification is required."`, `"Specialty is required."`
  - Date range validation (frontend & backend `400`): `"End Date must be on or after Start Date."`
  - Lookup no-match text: `"No matches found."`
  - Sample backend `400` messages:
    - Inactive Client: `"Selected client is not active. Only active clients may be used."`
    - Nonexistent Client: `"Selected client was not found."`
    - Invalid Shift: `"Selected shift was not found."`
    - Invalid Time: `"Start Time is required and must be a valid time."`
    - Unmapped Cert+Spec: `"Specialty '<spec>' is not mapped to Certification '<cert>'."`
    - Inactive Cert: `"Certification '<cert>' is not active."`
    - PerDiem Order Type: `"Selected order type must be an active Long Term order type."`
- **Timing / DOM Quirks Observed**:
  - `Shift` API returns 12-hour strings (`"07:00 AM"`, `"03:00 PM"`), while `<input type="time">` values are 24-hour (`"07:00"`, `"15:00"`).
  - `#order-certification` and `#order-specialty` are custom searchable button dropdowns (not `<select>`), and when selected their `innerText()` includes the inline clear `×` button (`"<name>\n×"`).
  - Client & Temp lookup results render inside `ul > li > button` (not `role="listbox"`).
  - `/api/clients` uses `fullName` (not `name`), and `/api/temps` uses `cellPhone` (not `phone`).
- **Console / Network Health**: Clean — zero `5xx` server errors during all UI and API flows (only intentional `401`/`400`/`404` probes from negative/cleanup tests).

## 3. Existing Flow Regression Spot-Checks
- `/orders` **New Order** modal: **PASS** — opens `"New Order"` with `#order-job-date` visible and `#order-start-date` absent (no bleed from Long Term modal).

## 4. Bugs / Defects Found
- *(None — all 7 scenarios passed live on Render + Neon staging)*

## 5. Staging Test Data Cleanup
- Temporary Inactive Client `ManualQA_InactiveClient_268955` (`id: 483`) was deleted cleanly via `DELETE /api/clients/483` (`200 OK`).
- Long Term Orders created during live verification (`ids: 9, 10, 11, 12, 13`): `DELETE /api/long-term-orders/:id` returned `404` (Delete Long Term Order is explicitly excluded from CTMQ-87 and scoped to a future ticket); skipped gracefully per the permanent Strictly Read-Only DB Policy (zero direct DB mutations executed).
