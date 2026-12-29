# Manual QA Verification Report — CTMQ-146

- **Executed At**: 2026-12-29T04:51:00Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon Staging)
- **Overall Verdict**: `PASS`
- **Summary**: 8/8 passed • 0 failed • 0 cannot verify

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | New Rate Group Starts Unpublished, Displays Top Publish Header & Remains Assignable to Client | PASS | Created RG `#3` (`publishedVersion: 0`, `publishedAtUtc: null`); top header shows `Not Published` + `"Publish this rate card"` + draft notice; `AssignRateGroupModal` lists unpublished RG & `PUT /api/clients/:id/rate-group` returns `200`. | Automate (Consolidated E2E Flow) |
| TC-02 | Unpublished Assigned Rate Group Defaults Timecard Rates to `0.00` (`rateMatchSource = "NotPublished"`) | PASS | `GET /api/accounting/timecards/order/:id` returned `rateMatchSource: "NotPublished"`, `rateGroupPublishedVersion: null`, Pay/Bill `0`. `TimecardPopupModal` displays `(Rate Group not published — 0.00)` and `0.00 \| 0.00` totals. | Automate (Consolidated E2E Flow) |
| TC-03 | Publish Rate Card as `v1` & Verify Timecard Resolves `v1` Rates, Weekend Split, and Version Badge | PASS | Clicking `"Publish this rate card"` returned `200` (`publishedVersion: 1`, `hasUnpublishedChanges: false`), banner `"Rate card published successfully (Version v1)."`, badge `Published v1`, list column `v1`, Weekday `1R=45/75` & `3R=52/82`, Saturday `1W=55/90` & `3W=62/97`, `TimecardPopupModal` shows `v1` (and `v3` on later check). | Automate (Consolidated E2E Flow) |
| TC-04 | Post-Publish Saved Draft Edits Flag `Unpublished changes` While Timecard Continues Using `v1` | PASS | Saved Group Settings + Weekend Period (`Sunday S1 -> Sunday S3`) + new rates (`60/95`, `65/100`, `70/110`, `75/115`) without publishing. Header displayed `Published v1` + `Unpublished changes` + amber draft notice; Manage Rate Groups row showed `v1` + `Unpublished changes`; Timecards continued returning `v1` rates & Saturday `WeekEnd` split (`rateGroupPublishedVersion: 1`). | Automate (Consolidated E2E Flow) |
| TC-05 | Re-Publish Rate Card as `v2`, Clear Badge, Apply `v2` on Timecard & Verify Immutable DB Snapshots | PASS | Clicking `"Publish this rate card"` incremented `1 -> 2`, cleared `Unpublished changes`, showed banner `"Rate card published successfully (Version v2)."`; Timecard switched immediately to `v2` (`60/95` & `65/100` for both Wednesday and Saturday under `Sunday S1 -> Sunday S3` weekend); read-only SQL confirmed `rate_groups.published_version = 2` and immutable `version_number = 1` & `2` rows in `rate_group_published_versions`. | Automate (Consolidated E2E Flow) |
| TC-06 | Cloning a Published Rate Group Resets Clone to Unpublished Draft State (`v0`) | PASS | Cloned published RG `#3` into RG `#4` via `/accounting/rate-groups/new` (`#clone-rate-group`); clone persisted with `publishedVersion: 0`, `publishedAtUtc: null`, `hasUnpublishedChanges: false`, copied `RN` certification, and displayed `Not Published` header. | Automate (Standalone) |
| TC-07 | Publish Endpoint Security (`401` Unauthenticated) & Missing Entity Guard (`404 Not Found`) | PASS | Unauthenticated `POST /api/accounting/rate-groups/:id/publish` returned `401`; authenticated `POST /api/accounting/rate-groups/999999999/publish` returned `404` (`{"message":"Rate Group was not found."}`); `GET /api/accounting/rate-groups` and `GET /api/accounting/rate-groups/:id` expose `publishedVersion`, `publishedAtUtc`, and `hasUnpublishedChanges`. | Automate (Standalone / Parameterized) |
| TC-08 | Re-Publishing Without Draft Edits Increments Version Cleanly (`v2 -> v3`) & In-Progress Feedback | PASS | Re-publishing `v2` with `hasUnpublishedChanges: false` returned `200`, incremented `publishedVersion: 3`, kept `hasUnpublishedChanges: false`, and displayed `"Rate card published successfully (Version v3)."`. | Bundle (Embedded in E2E Lifecycle or Manual Verified) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**:
  - `/accounting/rate-groups` (`Manage Rate Groups` list — columns: `Rate Group Name`, `Published Version`, `Status`, `Modified`, `Actions`)
  - `/accounting/rate-groups/new` (`Create New Rate Group`)
  - `/accounting/rate-groups/:id` (`RateGroupDetailPage`)
  - `/client/:id` (`ClientDetailPage` with `RATE GROUPS` card + `Add Rate Group` button opening `AssignRateGroupModal`)
  - `/accounting/timecards` (`TimecardPage` with `#timecard-order-id` filter + `Show Timecards` button opening `TimecardPopupModal`)
- **Observed Labels & Controls**:
  - **Create Rate Group (`/accounting/rate-groups/new`)**:
    - Inputs: `#rate-group-name` (`Rate Group Name`), `#rate-group-description` (`Rate Group Description`), `#clone-rate-group` (`Clone Rate Group` `<select>`)
    - Buttons: `Create Group`, `Clear`
  - **Rate Group Detail (`/accounting/rate-groups/:id`)**:
    - Top Publish Bar: `<button type="button">Publish this rate card</button>`, status pills `Not Published` (slate), `Published v{N}` (green, with `title="Published on ..."`), `Unpublished changes` (amber)
    - Draft/Unpublished Helper Text:
      - Never published: `Draft only — saving updates this rate card, but Orders/Timecards will not use these rates until you click Publish this rate card.`
      - Published with draft edits: `Unpublished changes saved — Orders/Timecards currently use Published v{N} (...) until you click Publish this rate card again.`
    - Group Settings: `#rg-settings-name`, `#rg-settings-description`, `#rg-weekend-start-day`, `#rg-weekend-start-shift`, `#rg-weekend-end-day`, `#rg-weekend-end-shift`, button `Save Group Settings`
    - Cert & Specialty Sections: button `New Certification Row` -> `#new-cert-row-select` + `Add Certification`; button `Add New Specialty Row`; button `Edit Rates` -> inputs with aria-labels `"{Specialty} Reg Pay Week Day Shift {1|2|3}"`, `"{Specialty} Reg Bill Week Day Shift {1|2|3}"`, `"{Specialty} Reg Pay Week End Shift {1|2|3}"`, `"{Specialty} Reg Bill Week End Shift {1|2|3}"` + `Save Rates` button (`PUT /api/accounting/rate-groups/{id}/certifications/{certId}/specialty-rows/{rowId}/rates`)
  - **Client Detail (`/client/:id`)**:
    - `RATE GROUPS` section -> button `Add Rate Group` -> `[role="dialog"]` containing `<select>` (`-- Select Rate Group --`) + `Cancel` + `OK` (`PUT /api/clients/{id}/rate-group`)
  - **Timecard Page & Popup (`/accounting/timecards`)**:
    - Filter input `#timecard-order-id` + button `Show Timecards` -> opens `[role="dialog"]` with `#timecard-popup-title` (`Timecard — Order #{id}`)
    - Summary card: `[aria-label="Timecard summary card"]`, `[title="Total Pay Hours | Total Billing Hours"]`, `[title="Total Pay Amount | Total Billing Amount"]`
    - Shift Detail pane: `Rate Group: {Name}` + `v{N}` badge (when published) OR `(Rate Group not published — 0.00)` (when `rateMatchSource === "NotPublished"`)
    - Action buttons inside popup: `Refresh` (updates in-place and shows `Refreshed hours and rates for Order #{id}.`), `Close`
- **Exact Validation / Toast Messages**:
  - Publish success banner: `"Rate card published successfully (Version v1)."`, `"Rate card published successfully (Version v2)."`, `"Rate card published successfully (Version v3)."`
  - Missing Rate Group 404 JSON: `{"message":"Rate Group was not found."}`
- **Timing / DOM Quirks Observed**:
  - **Shift boundary**: Shift 1 is `08:00–16:00`, Shift 2 is `16:00–00:00`, Shift 3 is `00:00–08:00`. An `8D` Order (`07:00 AM–03:00 PM`) splits into `1h` Shift 3 (`3R`/`3W`) + `7h` Shift 1 (`1R`/`1W`). Setting distinct rates for both Shift 1 and Shift 3 (or using `08:00–16:00`) makes Pay/Bill verification crystal clear.
  - **Default `"No Selections"` specialty row**: Adding Certification `RN` automatically creates a default `"No Selections"` specialty row alongside any added `ER` row, so there are 2 `Edit Rates` buttons under `RN`; scope to the row containing `ER` (or `.last()`).
  - **No `DELETE /api/accounting/rate-groups/:id` API**: Returns `404` (deletion endpoint not implemented yet); cleanup skips Rate Group deletion gracefully per Rule 0.
- **Console / Network Health**: Clean — zero `5xx` errors; only expected `401` during negative auth test.

## 3. Existing Flow Regression Spot-Checks
- `/accounting` landing page & `Manage Rate Groups` / `Timecards` navigation: PASS
- Client Detail `RATE GROUPS` section & `AssignRateGroupModal`: PASS
- Timecard `Refresh` recalculation action inside `TimecardPopupModal`: PASS

## 4. Bugs / Defects Found
- *(None — all 8 scenarios passed live on Render + Neon staging)*

## 5. Staging Test Data Cleanup
- Temporary manual verification entities created: Rate Group `#3` (`ManualQA_CTMQ146_RG_1798519453965`), Clone Rate Group `#4` (`ManualQA_CTMQ146_Clone_*`), Client `#963`, Temp `#983`, Orders `#588` & `#589`.
- Because `DELETE /api/accounting/rate-groups/:id` and `DELETE /api/orders/:id` do not exist on staging (`404`/`405`) and Orders link Client `#963` & Temp `#983`, direct DB deletion was strictly skipped per Rule 0 (Strictly Read-Only DB Policy).
- Temporary scratch scripts deleted after verification.
