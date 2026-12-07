# Manual QA Verification Report — CTMQ-97

- **Executed At**: 2026-12-07T06:51:22Z
- **Environment**: `https://ctmq-7r5p.onrender.com` (Render + Neon PostgreSQL `neondb`)
- **Overall Verdict**: `PASS`
- **Summary**: 6/6 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Single top action bar and no bottom action bar across New Order, Edit Order, and New Long Term Order modals | PASS | Verified live across **New Order** (`/orders`), **Edit Order #35** (`/orders`), and **New Long Term Order** (`/long-term`): modal card (`flex max-h-[90vh] ...`) has **exactly 3 direct children** (Header, Top Action Bar, Scrollable Body) and **exact count === 1** for each of `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`. Zero bottom action bar, zero empty footer, zero stray bottom divider (`nextElementSibling === null`). | Automate (Standalone / Cross-Modal Layout Check) |
| TC-02 | Top action bar full behavior preserved on Orders (New & Edit Order modals) | PASS | Verified live via top action bar: `Reset Form` cleared `2026-12-20` -> `""` keeping modal open; `Save & Clone` returned `201` with `"Order created successfully. Form values retained for cloning."` keeping `2026-12-21`; `Save & New` returned `201` with `"Order created successfully. Ready for next order."` resetting form; `Save & Done` showed `"Saving..."` + all 4 buttons `disabled: true` while in flight, returned `201`, closed modal, and displayed `"Order created successfully."`; **Edit Order #35** updated date via top `Save & Done` (`200`), closed modal, and showed `"Order #35 updated successfully."`. | Bundle / Augment Existing Orders Regression |
| TC-03 | Top action bar behavior preserved on New Long Term Order modal (`/long-term`) | PASS | Verified live on `/long-term`: top `Reset Form` cleared `#order-start-date` (`2026-12-25` -> `""`) without closing; top `Save & Done` sent `POST /api/long-term-orders` (`201`), closed modal, and displayed `"Long term order created successfully."`. | Skip — Already Automated / Augment Existing Long Term Spec |
| TC-04 | Form validation & FeedbackBanner notifications via top action bar | PASS | Verified on both `/orders` New Order and `/long-term` New Long Term Order: clicking top `Save & Done` (and `Save & New`) with empty mandatory fields displayed `[role="alert"]` `"Client is required."`, kept modal open, kept all buttons enabled (`disabled: false`), and preserved single top action bar (count === 1 each). | Skip — Already Automated (Duplicate) |
| TC-05 | Pinned header & top action bar with scrollable `max-h-[90vh]` form body | PASS | Verified at constrained viewport `1280x550` on both New Order and New Long Term Order modals: card height `495px` (`<= 90vh`), body scrolled (`scrollTop: 55`, `scrollHeight: 402`, `clientHeight: 347`, `paddingBottom: 20px`), header stayed pinned at `y=44`, top action bar stayed pinned at `y=123`, `afterScrollElSibling: null`. | Automate (Bundled into CTMQ-97 Layout & Scroll Test) |
| TC-06 | Access control for `/orders` and `/long-term` | PASS | Unauthenticated navigation to `/orders` and `/long-term` both redirected to `https://ctmq-7r5p.onrender.com/login`. | Skip — Already Automated (Duplicate) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/login`, `/orders`, `/long-term`
- **Observed Modal Card Structure (Shared `OrderFormModal`)**:
  - Dialog wrapper: `[role="dialog"]` (`fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4`)
  - Modal card (`[role="dialog"] > div`): `flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-white shadow-xl`
  - **Direct Child 0 (Header)**: `flex items-center justify-between border-b border-slate-200 px-6 py-4` (contains heading `New Order` / `Edit Order #<id>` / `New Long Term Order` + `button[aria-label="Close"]`)
  - **Direct Child 1 (Top Action Bar)**: `flex flex-wrap items-center justify-end gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3` (contains `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form` — 1 instance each)
  - **Direct Child 2 (Scrollable Body)**: `space-y-5 overflow-y-auto px-6 py-5` (`overflowY: auto`, `paddingBottom: 20px`, `borderBottomWidth: 0px`, `nextElementSibling: null`)
- **Edit Order Entry Trigger on `/orders`**:
  - First cell in each `tbody tr` contains an Order ID `<button>` (e.g., `"35"`) which opens `"Edit Order #35"`.
- **In-Flight Saving State**:
  - While `POST /api/orders` is in flight, `Save & Done` text becomes `"Saving..."` and all 4 top action bar buttons (`Saving...`, `Save & New`, `Save & Clone`, `Reset Form`) have `disabled: true`.
- **Exact Validation / Success Messages**:
  - Validation banner (`[role="alert"]`): `"Client is required."`
  - Orders Save & Done: `"Order created successfully."`
  - Orders Save & New: `"Order created successfully. Ready for next order."`
  - Orders Save & Clone: `"Order created successfully. Form values retained for cloning."`
  - Edit Order Save & Done: `"Order #<id> updated successfully."`
  - Long Term Save & Done: `"Long term order created successfully."`
- **Timing / DOM Quirks Observed**:
  - **Critical Regression Impact Check**: Existing automation specs from `CTMQ-86` / `CTMQ-87` / Edit Order tickets that previously asserted `count === 2` for action buttons or clicked `.nth(1)` (bottom action bar) will now fail due to this intentional UI change and **must** be audited and updated!
- **Console / Network Health**: Clean — zero `5xx` server errors; only the expected initial pre-login `401` on `/api/auth/me`.

## 3. Existing Flow Regression Spot-Checks
- `/orders` Create (`Save & Clone`, `Save & New`, `Save & Done`, `Reset Form`): PASS
- `/orders` Edit Order via Order ID button (`PUT /api/orders/:id`): PASS
- `/long-term` Create (`Reset Form`, `Save & Done`, `POST /api/long-term-orders`): PASS

## 4. Bugs / Defects Found
- *(None — all 6 verified scenarios passed on Render + Neon staging)*

## 5. Staging Test Data Cleanup
- Deleted all 3 created `orders` rows (`id`: `33`, `34`, `35`) and 1 `long_term_orders` row (`id`: `1`) directly from Neon PostgreSQL (`neondb`), restoring staging to clean baseline.
