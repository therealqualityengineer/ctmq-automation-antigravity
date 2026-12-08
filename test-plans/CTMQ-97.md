# Test Plan: CTMQ-97 - [Orders/Long Term] Remove duplicate bottom action buttons from Order popup modal
**Jira Sub-task:** [QA Testing Antigravity](CTMQ-98)
**Status:** Automated & Verified (100% Pass)

### Summary & Objectives
Verify that the shared `OrderFormModal` component removes the duplicate bottom action bar (**Save & Done**, **Save & New**, **Save & Clone**, **Reset Form**) across all three entry points (**New Order** on `/orders`, **Edit Order** on `/orders`, and **New Long Term Order** on `/long-term`), while preserving the single top action bar directly beneath the modal header, all four button behaviors (validation, loading/disabled `Saving...` states, `FeedbackBanner` notifications, close/new/clone/reset), clean `max-h-[90vh]` scrollable body layout without any leftover empty footer or stray bottom divider, and Staffing Admin access control.

### Preconditions & Setup
- Authenticated as a Staffing Admin user on Render staging.
- At least one Active Client, Active Certification with a mapped Active Specialty, Active Shift, and Active Order Types (`PerDiem` and `LongTerm`) exist in staging.
- At least one existing Order exists on `/orders` (or is created as precondition) to test **Edit Order** mode.

### Test Scenarios

| Scenario ID | Type | Description | Test Steps | Expected Result | Testing Technique |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-01 | Positive | Single top action bar and no bottom action bar across New Order, Edit Order, and New Long Term Order modals | 1. Navigate to `/orders` and open **New Order** modal.<br>2. Inspect modal header, top action bar, scrollable body, and bottom area.<br>3. Close modal, open an existing order in **Edit Order** mode on `/orders`, and inspect action bar placement and button counts.<br>4. Navigate to `/long-term`, open **New Long Term Order** modal, and inspect action bar placement and button counts. | Across all 3 modals (**New Order**, **Edit Order**, **New Long Term Order**):<br>- Exactly 1 instance each of **Save & Done**, **Save & New**, **Save & Clone**, and **Reset Form** exists inside the modal.<br>- The action bar sits directly beneath the modal header and above the scrollable form body.<br>- No duplicate bottom action bar, leftover empty footer container, or stray bottom divider exists below the form body. | Equivalence Partitioning |
| TC-02 | Positive | Top action bar full behavior preserved on Orders (New & Edit Order modals) | 1. Open **New Order** on `/orders`, fill valid required fields, and click top **Reset Form**.<br>2. Fill valid required fields and click top **Save & Clone**; inspect `FeedbackBanner` and pre-filled fields.<br>3. Adjust a field (e.g., Job Date) and click top **Save & New**; inspect `FeedbackBanner`, open modal state, and reset defaults.<br>4. Fill valid fields and click top **Save & Done**; verify disabled/`Saving...` state while in flight, order persistence, and modal closure.<br>5. Re-open the created order in **Edit Order** mode, modify an editable field, and click top **Save & Done**. | - **Reset Form** restores defaults without saving or closing.<br>- **Save & Clone** persists order, displays success `FeedbackBanner`, and keeps modal open with entered values.<br>- **Save & New** persists order, displays success `FeedbackBanner`, keeps modal open, and resets to defaults.<br>- **Save & Done** disables buttons / shows `Saving...` while saving, persists create/edit changes, and closes the modal. | State Transition Testing |
| TC-03 | Positive | Top action bar behavior preserved on New Long Term Order modal (`/long-term`) | 1. Navigate to `/long-term` and open **New Long Term Order** modal.<br>2. Populate fields and click top **Reset Form** to verify reset behavior.<br>3. Fill valid Long Term Order fields (Client, Start Date, End Date, Shift, Start/End times, Certification, Specialty, LongTerm Type) and click top **Save & Done**. | - Top **Reset Form** resets inputs to Long Term defaults without closing.<br>- Top **Save & Done** creates the Long Term Order cleanly, persists it on `/long-term`, and closes the modal. | Equivalence Partitioning |
| TC-04 | Negative | Form validation & FeedbackBanner notifications via top action bar | 1. Open **New Order** on `/orders` (and **New Long Term Order** on `/long-term`).<br>2. Leave mandatory fields incomplete and click top **Save & Done** (and verify **Save & New**). | - Validation error messages / `FeedbackBanner` notifications render cleanly.<br>- Submission is prevented and modal stays open.<br>- Only the single top action bar remains rendered; buttons stay enabled after validation rejection. | Error Guessing |
| TC-05 | Edge | Pinned header & top action bar with scrollable `max-h-[90vh]` form body | 1. Open **New Order** on `/orders` and **New Long Term Order** on `/long-term` in a constrained-height viewport (e.g., `1280x650`) so the form body overflows vertically.<br>2. Scroll the `overflow-y-auto` form body all the way to the bottom.<br>3. Inspect header, top action bar, modal height, and bottom spacing. | - Modal fits cleanly within `max-h-[90vh]`.<br>- Modal header and top action bar remain pinned and visible at the top while scrolled.<br>- Bottom of scrollable body has clean spacing with no leftover empty footer container or stray bottom divider. | Boundary Value Analysis |
| TC-06 | Negative | Access control for `/orders` and `/long-term` | 1. In an unauthenticated browser context, navigate directly to `/orders`.<br>2. Navigate directly to `/long-term`. | Both `/orders` and `/long-term` redirect unauthenticated users to `/login` without rendering Order modals or data. | State Transition Testing |

### Required Test Data
- **Admin Credentials**: Active Staffing Admin account (from `.env` / authenticated session).
- **Order Seed Data**: Active Client, Active Shift (with default Start/End times), Active Certification with mapped Active Specialty, Active `PerDiem` and `LongTerm` Order Types, valid Job Date / Long Term Date Range.
- **Cleanup**: Any orders created during testing must be deleted/cleaned up after verification.

---

### Automation Triage & Execution Summary
- **Manual Verification**: `6/6` passed live in Chrome on Render staging (`test-plans/CTMQ-97-manual-report.md`).
- **Playwright Suite Execution**: `8/8` passed (`32.9s`) across `tests/ordersModalActionBar.spec.ts` (`2/2`) and graph-linked `tests/ordersNewModal.spec.ts` (`6/6`).

| Scenario ID | Disposition | Spec / Coverage Reference |
| :--- | :--- | :--- |
| TC-01 | `Automated (Bundled / Loop)` | `tests/ordersModalActionBar.spec.ts` (`TC-01/TC-05`) & `tests/ordersNewModal.spec.ts` (`TC-01/TC-08/TC-09`) |
| TC-02 | `Automated (Bundled / Loop)` | `tests/ordersModalActionBar.spec.ts` (`TC-02/TC-03` — `Saving...` disabled state & Edit Order `Save & Done`) + `tests/ordersNewModal.spec.ts` (`Save & New`, `Save & Clone`, `Save & Done`, `Reset Form`) |
| TC-03 | `Automated (Bundled / Loop)` | `tests/ordersModalActionBar.spec.ts` (`TC-02/TC-03` — `/long-term` `Reset Form` & `Save & Done`) |
| TC-04 | `Skipped (Already Automated)` | `tests/ordersNewModal.spec.ts` (`TC-01/TC-08/TC-09` — empty submit `FeedbackBanner`, 7 inline errors & button recovery) |
| TC-05 | `Automated (Bundled / Loop)` | `tests/ordersModalActionBar.spec.ts` (`TC-01/TC-05` — constrained `1280x550` viewport `max-h-[90vh]` scroll & pinned header/top bar) |
| TC-06 | `Skipped (Already Automated)` | `tests/ordersLongTermNavigation.spec.ts` (`TC-04 - Unauthenticated direct access to /orders and /long-term redirects to /login`) |

- **Assets Created / Updated**:
  - New Spec: `tests/ordersModalActionBar.spec.ts`
  - Updated Spec: `tests/ordersNewModal.spec.ts`
  - Updated Page Object: `pages/OrdersPage.ts`
  - Updated Test Data: `test-data/ordersData.ts`
  - Updated Utility: `utils/testCleanup.ts` (added `longTermOrder` tracking & DB teardown fallback)
