# Manual QA Verification Report — CTMQ-108

- **Executed At**: 2026-12-13T09:07:48Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon)
- **Overall Verdict**: `PASS`
- **Summary**: 5/5 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | `/long-term` 10-column placement, compact `O`/`F`/`V` pill badge styling, `title` & `aria-label` tooltips & `/orders` parity | PASS | `/long-term` renders exact 10 columns (`Long Term Order ID`, `Status`, `Client`, `Temp`, `Job Start Date`, `Job End Date`, `Shift`, `Certification`, `Specialty`, `Order Type`) with `Status` immediately after `Long Term Order ID` and before `Client`, zero out-of-scope `<select>` filter dropdowns, `+ New` button, updated search placeholder, and pagination. `O` (`bg-green-100 text-green-700`, `title="Open"`, `aria-label="Open"`), `F` (`bg-blue-100 text-blue-700`, `title="Filled"`, `aria-label="Filled"`), and `V` (`bg-red-100 text-red-700`, `title="Voided"`, `aria-label="Voided"`) match `/orders` badge classes and attributes identically. | Automate (Consolidated UI/Badge & Parity Test) |
| TC-02 | Create (`Open` / `Filled`), Edit popup bold status box & automatic `Open` ↔ `Filled` transitions on `/long-term` | PASS | Create mode (`New Long Term Order`) hides `[data-testid="order-status-box"]`. Created Open LT `#152` (no Temp -> `201`, `status: "Open"`, DB `'Open'`, green `O` badge with `title`/`aria-label="Open"`, Edit modal bold `Status: Open`) and Filled LT `#153` (with Temp -> `201`, `status: "Filled"`, DB `'Filled'`, blue `F` badge with `title`/`aria-label="Filled"`, Edit modal bold `Status: Filled`). Editing `#152` to assign Temp transitioned `Open` → `Filled` (blue `F`, bold `Status: Filled`); clearing Temp transitioned `Filled` → `Open` (green `O`, bold `Status: Open`). | Automate (Standalone / Parameterized Loop) |
| TC-03 | Void Long Term Order modal workflow (`POST /api/long-term-orders/{id}/void`), red `V` refresh & Voided read-only lockout | PASS | Opening `#152` displayed `Void Order`; cancelling `Confirm Void Long term order` preserved `Status: Open`; confirming called `POST /api/long-term-orders/152/void` (`200`, `status: "Voided"`), immediately updated `[data-testid="order-status-box"]` to bold red `Status: Voided`, displayed banner `"Long term order #152 voided successfully."`, disabled `Save & Done`/`Save & New`/`Save & Clone`/`Reset Form`/inputs, hid `Void Order`, kept `Close` enabled, and refreshed table row to red `V` (`bg-red-100 text-red-700`, `title="Voided"`, `aria-label="Voided"`). `PUT` returned `400` (`"Voided orders cannot be edited."`) and re-void returned `400` (`"Long term order is already voided."`). | Skip — Already Automated (`tests/orders/orderStatusAndVoid.spec.ts` `TC-03/TC-04`) or assert `aria-label="Voided"` in CTMQ-108 badge test |
| TC-04 | `/long-term` `colSpan="10"` table states (`Loading…`, `No records found.`, error) & search by status (`Open`, `Filled`, `Voided`) and attributes | PASS | Verified `colSpan="10"` on `Loading…`, `No records found.`, and `Could not load long term orders. Please try again.` (`500`). Case-insensitive status search matched `Open` (`65` Open), `filled` (`80` Filled), `VOIDED` (`5` Voided), and ID search (`153` -> `1` match). | Skip — Already Automated (`tests/orders/orderStatusAndVoid.spec.ts` `TC-05/TC-06` & `tests/long-term-orders/longTermList.spec.ts`) |
| TC-05 | `[Authorize]` access control (`401` / `/login` redirect) & non-destructive DB integrity on `long_term_orders` | PASS | Unauthenticated `/long-term` redirected to `/login`; unauthenticated `GET`, `POST`, `PUT`, `POST .../void` on `/api/long-term-orders` all returned `401`. Strictly read-only DB audit verified `long_term_orders.status` is `character varying(20) NOT NULL` across `150` rows (`65 Open`, `80 Filled`, `5 Voided`), `0` NULLs, `0` invalid statuses, and `0` Open/Filled mismatches. | Bundle / Partially Already Automated (`longTermList.spec.ts` + `orderStatusAndVoid.spec.ts`) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/login`, `/long-term`, `/orders`
- **Long Term Table Column Headers (10 exact columns)**:
  - `Long Term Order ID`, `Status`, `Client`, `Temp`, `Job Start Date`, `Job End Date`, `Shift`, `Certification`, `Specialty`, `Order Type`
- **Compact `O` / `F` / `V` Status Pill Badges (Exact DOM in `td:nth-child(2) span`, identical on `/long-term` and `/orders`)**:
  - `Open`: text `"O"`, `title="Open"`, `aria-label="Open"`, classes `inline-flex min-w-[1.5rem] items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold bg-green-100 text-green-700`
  - `Filled`: text `"F"`, `title="Filled"`, `aria-label="Filled"`, classes `inline-flex min-w-[1.5rem] items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold bg-blue-100 text-blue-700`
  - `Voided`: text `"V"`, `title="Voided"`, `aria-label="Voided"`, classes `inline-flex min-w-[1.5rem] items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold bg-red-100 text-red-700`
- **Popup Modal Status Box & Void Confirmation Dialog**:
  - Status box: `[data-testid="order-status-box"]` (absent in Create mode, bold `fontWeight: "700"` `Status: Open` / `Status: Filled` / `Status: Voided` in Edit mode).
  - Confirmation dialog: nested inside outer `[role="dialog"]`, uniquely targeted via `page.getByRole('dialog', { name: /Confirm Void/i })` (`aria-labelledby="void-order-confirm-title"`, heading `"Confirm Void Long term order"`).
  - Void success banner (`[role="status"]`): `"Long term order #<id> voided successfully."`
- **Table Layout & Search**:
  - Zero `<select>` dropdowns in `<main>` (no out-of-scope status filter dropdown).
  - Search input placeholder: `"Search by Long Term Order ID, client, temp, certification, specialty, or status"`.
  - State rows (`colSpan="10"`): `"Loading…"`, `"No records found."`, `"Could not load long term orders. Please try again."`.
- **Timing / DOM Quirks Observed**:
  - Submitting the Search form with the **same** query string does not trigger a duplicate fetch; when testing `500` error state on `/long-term`, supply a distinct search query or intercept on initial navigation.
  - Because the Void confirmation dialog is rendered nested inside the Edit modal's `[role="dialog"]`, use `page.getByRole('dialog', { name: /Confirm Void/i })` rather than `getByRole('dialog').filter({ hasText: /Confirm Void/i })` (which matches both outer and inner dialogs).
- **Console / Network Health**: Clean during all normal flows (only expected `/api/auth/me` `401` on `/login`, expected `400`/`401`/`404` during negative API checks, and simulated `500` during error-row check).

## 3. Existing Flow Regression Spot-Checks
- `/orders` 10-column table (`Order ID`, `Status`, `LT Order ID`, `Client`, ...) and compact `O` / `F` badges (`title` + `aria-label` + Tailwind classes): **PASS** (100% parity with `/long-term`).

## 4. Bugs / Defects Found
- *(None — all 5 verified scenarios passed 100% on Render staging)*

## 5. Staging Test Data Cleanup
- Created 2 temporary Long Term Orders (`#152` soft-voided via official `POST /api/long-term-orders/152/void`, `#153` Filled).
- Confirmed `DELETE /api/long-term-orders/153` returns `404` (permanent delete is out of scope for `CTMQ-108`). Per permanent Strictly Read-Only DB Policy (Rule 0), direct database deletion was skipped cleanly.
