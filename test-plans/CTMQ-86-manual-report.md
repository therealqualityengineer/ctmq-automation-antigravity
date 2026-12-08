# Manual QA Verification Report — CTMQ-86

- **Executed At**: 2026-12-07T02:38:00Z
- **Environment**: `https://ctmq-7r5p.onrender.com` (Render + Neon PostgreSQL `neondb`)
- **Overall Verdict**: `PASS`
- **Summary**: 11/11 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Modal shell, top/bottom action bars, mandatory asterisks, and excluded legacy controls | PASS | `/orders` renders `New` button (`bg-blue-600`). Dialog `[role="dialog"][aria-labelledby="order-form-modal-title"]` (`<h2>New Order</h2>`) displays `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form` at both top (`y=238`) and bottom (`y=706`), plus `Close` (`aria-label="Close"`). 8 mandatory labels carry red `*` (`text-red-500`); `Temp Name` has no `*`. 0 of 19 excluded legacy controls present. | Bundle (UI / Shell / Asterisks / Exclusions) |
| TC-02 | Client lookup: Active-only Search, Enter, Browse, Select, Clear & No matches | PASS | `Browse` lists Active clients only (excludes seeded Inactive client). `Search` button and `Enter` key return matching Active client (`Matching Active Clients` panel); clicking result populates `#order-client`; `Clear` resets input & closes panel. Searching Inactive client shows `No matches found.` | Automate (Standalone / Combined Active Lookup Flow) |
| TC-03 | Temp Name lookup: Active-only Search, Enter, Browse, Select, Clear & No matches | PASS | `Browse` lists Active temps only (excludes seeded Inactive temp). `Enter` & `Search` return matching Active temp (`Matching Active Temps` panel); selecting populates `#order-temp` with full name; `Clear` resets input & closes panel. Searching Inactive temp shows `No matches found.` | Automate (Standalone / Combined Active Lookup Flow) |
| TC-04 | Dynamic master data: Job Date, Shift auto-fill Start/End, Active Cert -> mapped Specialty cascade & Active PerDiem Type default | PASS | `#order-type` defaults to `Per Diem` (`isDefault: true`), includes secondary Active `PerDiem`, excludes `Hidden` and `LongTerm`. `#order-job-date` accepts typed `YYYY-MM-DD`. Selecting Shift `8D` auto-fills `#order-start-time` (`07:00`) and `#order-end-time` (`15:00`). `#order-certification` searchable listbox shows Active certs only (excludes Inactive cert); selecting `RN` enables `#order-specialty` with `ER` only; switching to `CertB` resets `#order-specialty` to `Select Specialty` and filters to `SpecB` only. | Automate (Standalone) |
| TC-05 | Save & Done persists both filled (with Temp) and open/unfilled (`temp_id = NULL`) orders | PASS | Both return `201 Created`, close modal, display `Order created successfully.` on `/orders`, and persist accurately in Neon `orders` table (`temp_id = 15` for filled, `temp_id = NULL` for open). | Automate (Standalone) |
| TC-06 | Save & New persists order, shows in-modal success, keeps modal open & resets to defaults | PASS | Returns `201 Created`, keeps modal open, displays `"Order created successfully. Ready for next order."`, clears all fields, disables Specialty (`Select Certification first`), and restores default Order Type (`Per Diem`). | Automate (Standalone) |
| TC-07 | Save & Clone persists order, retains all entered values & saves adjusted clone | PASS | Returns `201 Created`, keeps modal open with `"Order created successfully. Form values retained for cloning."`, preserves all 9 field values (including non-default Order Type), and saving modified Job Date creates a 2nd distinct `orders.id`. | Automate (Standalone) |
| TC-08 | Reset Form clears fields, selections, and validation errors without saving or closing | PASS | Zero `POST /api/orders` calls fired; modal stays open; all inputs, lookup selections, and `[role="alert"]` banners clear; default Order Type (`Per Diem`) restored and Specialty disabled. | Bundle (with Save & New / Reset flow or Validation recovery) |
| TC-09 | Frontend mandatory field validation & submit button recovery | PASS | Empty submit displays `[role="alert"]` (`"Client is required."`) plus 7 inline field errors (`Client is required.`, `Job Date is required.`, `Shift is required.`, `Start Time is required.`, `End Time is required.`, `Certification is required.`, `Specialty is required.`). All 3 save buttons remain `disabled: false` (never stuck). | Automate (Standalone / Bundled with Reset) |
| TC-10 | Backend `POST /api/orders` auth guard (`401`), validation rejection matrix (`400`), & active-only filters | PASS | Unauthenticated `POST /api/orders` returns `401`. All 10 invalid authenticated payloads return `400` clean JSON (zero `500`s). `GET /api/clients?status=Active` and `GET /api/temps?status=Active` return paginated `{ items, page, pageSize, totalCount }` excluding Inactive records. | Parameterized Loop (API Security & Validation Matrix) |
| TC-11 | Editable Start/End override, bottom toolbar parity, Close dismissal & DB integrity | PASS | Overriding Shift times to `08:30` / `16:45` and saving via bottom toolbar `Save & Done` persists `08:30:00` / `16:45:00` in Neon `orders`. `Close` dismisses without `POST`. All core tables (`users`, `temps`, `clients`, `certifications`, `specialties`, `status_options`, `shift_options`, `order_types`) remain 100% intact. | Bundle (into Save & Done / Override flow & DB check) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/orders`, `/clients`, `/temps`, `/admin/shifts`, `/admin/order-types`
- **Observed Labels, IDs & Controls**:
  - Orders Page launch button: `getByRole('button', { name: 'New' })` (`h1` = `"Orders"`, helper text `"Use the New button above to create a new Per Diem order."`)
  - Modal dialog: `getByRole('dialog', { name: 'New Order' })` (`aria-labelledby="order-form-modal-title"`, `h2` = `"New Order"`)
  - Close button: `dialog.getByRole('button', { name: 'Close' })` (`aria-label="Close"`)
  - Duplicated Top & Bottom action buttons (exact text, 2 of each in DOM order — `.first()` = top bar, `.nth(1)` = bottom bar):
    - `"Save & Done"`, `"Save & New"`, `"Save & Clone"`, `"Reset Form"`
  - Client Lookup: `#order-client` (`placeholder="Type client name and press Enter..."`) + 1st set of `"Search"`, `"Browse"`, `"Clear"` buttons (`nth(0)`). Results header: `"Matching Active Clients"`, empty state: `"No matches found."`, clickable `<button>` entries per client.
  - Temp Name Lookup: `#order-temp` (`placeholder="Optional — type temp name and press Enter..."`) + 2nd set of `"Search"`, `"Browse"`, `"Clear"` buttons (`nth(1)`). Results header: `"Matching Active Temps"`, empty state: `"No matches found."`, clickable `<button>` entries per temp.
  - Job Date: `#order-job-date` (`<input type="date">`)
  - Order Type: `#order-type` (`<select>`, default `"Select Order Type"`, pre-selected to active `isDefault` `PerDiem` option `"Per Diem"`)
  - Shift: `#order-shift` (`<select>`, default `"Select Shift"`)
  - Start / End Times: `#order-start-time`, `#order-end-time` (`<input type="time">`, values in 24-hour `HH:MM` format, e.g., Shift `8D` `07:00 AM`–`03:00 PM` auto-fills `07:00` and `15:00`)
  - Certification: `#order-certification` (`<button aria-haspopup="listbox">`, placeholder `"Select Certification"`). Clicking opens sibling dropdown with `<input placeholder="Search...">` and `<ul role="listbox">` containing `<li>` items (`role="option"` or `li` text).
  - Specialty: `#order-specialty` (`<button aria-haspopup="listbox">`, initially disabled with `"Select Certification first"`, enabled with `"Select Specialty"` once Certification is chosen; clears automatically when Certification changes).
- **Exact Validation / Success Messages**:
  - Save & Done (on `/orders` page): `"Order created successfully."`
  - Save & New (in-modal banner): `"Order created successfully. Ready for next order."`
  - Save & Clone (in-modal banner): `"Order created successfully. Form values retained for cloning."`
  - Frontend empty submit banner (`[role="alert"]`): `"Client is required."`
  - Frontend inline errors: `"Client is required."`, `"Job Date is required."`, `"Shift is required."`, `"Start Time is required."`, `"End Time is required."`, `"Certification is required."`, `"Specialty is required."`
  - Backend `POST /api/orders` `400` messages:
    - Missing mandatory: `"Client is required."`
    - Inactive client: `"Selected client is not active. Only active clients may be used."`
    - Nonexistent client: `"Selected client was not found."`
    - Inactive temp: `"Selected temp is not active. Only active temps may be assigned."`
    - Unmapped Cert+Spec: `"Specialty '<spec>' is not mapped to Certification '<cert>'."`
    - Inactive cert: `"Certification '<cert>' is not active."`
    - Hidden / LongTerm order type: `"Selected order type must be an active Per Diem order type."`
    - Invalid shift: `"Selected shift was not found."`
    - Invalid time: `"Start Time is required and must be a valid time."`
- **API Request / Response Shapes**:
  - `POST /api/orders` request: `{ clientId, tempId (number | null), jobDate ("YYYY-MM-DD"), shiftOptionId, startTime ("HH:MM"), endTime ("HH:MM"), certification, specialty, orderTypeId }`
  - `POST /api/orders` `201` response: `{ id, clientId, clientName, tempId, tempName, jobDate, shiftOptionId, shiftName, startTime ("07:00 AM"), endTime ("03:00 PM"), certification, specialty, orderTypeId, orderTypeName, createdAt, updatedAt }`
  - `GET /api/clients?status=Active` and `GET /api/temps?status=Active` return paginated objects `{ items: [...], page, pageSize, totalCount }` (not bare arrays).
- **Timing / DOM Quirks Observed**:
  - Searchable Certification & Specialty dropdowns use custom `<button aria-haspopup="listbox">` + `<ul role="listbox">` (not native `<select>`), with `<li>` / `<span>` items rather than `<button>` items; scope option clicks inside the trigger's parent container.
  - `Close` button also appears inside open lookup results panels (`Matching Active Clients` / `Matching Active Temps`), so always target the modal's close button via `dialog.locator('button[aria-label="Close"]')`.
  - No `DELETE /api/orders/:id` endpoint exists in CTMQ-86 (deferred per Exclusions), so automated tests creating orders must clean up created order rows via Neon PostgreSQL (`DELETE FROM orders WHERE id = ANY($1::bigint[])`) in teardown / `utils/dbClient.ts` before deleting parent test Clients/Temps/OrderTypes!
- **Console / Network Health**: Clean — zero `5xx` errors; only expected `401` on initial `/api/auth/me` pre-login check and intentional `400` negative API calls in TC-10.

## 3. Existing Flow Regression Spot-Checks
- `/clients`: PASS — rendered cleanly with zero regressions.
- `/temps`: PASS — rendered cleanly with zero regressions.
- `/admin/shifts`: PASS — heading `"Shifts"` rendered cleanly.
- `/admin/order-types`: PASS — heading `"Order Types"` rendered cleanly.

## 4. Bugs / Defects Found
- *(None — all 11 verified scenarios passed on Render + Neon staging)*

## 5. Staging Test Data Cleanup
- Deleted all 6 created `orders` rows (`id` 1–6) from Neon PostgreSQL (`DELETE FROM orders WHERE id = ANY(...)`).
- Deleted all temporary `ManualQA_*` entities via REST APIs: 2 Temps, 2 Clients, 1 Specialty, 2 Certifications, 3 Order Types.
- Verified post-cleanup DB table counts match baseline identically: `orders: 0, clients: 1, temps: 3, certifications: 1, specialties: 1, order_types: 2`.
