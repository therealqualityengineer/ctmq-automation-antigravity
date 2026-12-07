# Test Plan: CTMQ-90 - [Temp/Client] Post-Create Transition to View Mode & Mode-Scoped Action Buttons
**Jira Sub-task:** [QA Testing Antigravity](CTMQ-100)
**Status:** Automated & Verified (`5/5` Playwright tests passed in `17.1s`, `7/7` Manual QA scenarios passed live)

### Summary & Objectives
Verify that creating a new Temp (`/temp/new`) or Client (`/client/new`) transitions immediately into read-only **View** mode (`/temp/:id` / `/client/:id`) with a one-shot creation success banner and **only** `Edit` and `Delete` action buttons; verify that **Create** and **Edit** modes display **only** `Save` and `Cancel` (hiding `Delete`); verify post-create `Edit` (`PUT`) and `Delete` (`DELETE`) flows, error retention during Create, and clean reload / Back-Forward history behavior without stale banners.

### Preconditions & Setup
- Signed in as an active **Staffing Admin** user.
- At least one active Temp Status option, Client Status option, active Certification, and mapped active Specialty exist in Admin General Settings.
- Unique emails and valid 5-digit US ZIP codes (for County auto-population) available for test creation.
- All newly created test Temp and Client records are cleaned up via `cleanup` fixture after test execution.

### Test Scenarios & Automation Triage Matrix

| Scenario ID | Type | Description | Testing Technique | Manual QA | Automation Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-01 | Positive | Temp Create transitions to View mode and supports immediate Edit, Cancel, Update & Delete | State Transition | PASS | `Automated (Standalone)` — [`tests/postCreateViewMode.spec.ts`](../tests/postCreateViewMode.spec.ts) (`TC-01`) |
| TC-02 | Positive | Client Create transitions to View mode and supports immediate Edit, Cancel, Update & Delete | State Transition | PASS | `Automated (Standalone)` — [`tests/postCreateViewMode.spec.ts`](../tests/postCreateViewMode.spec.ts) (`TC-02`) |
| TC-03 | Positive | Existing Temp & Client View/Edit mode button visibility parity | Decision Table / State Transition | PASS | `Automated (Bundled)` — [`tests/postCreateViewMode.spec.ts`](../tests/postCreateViewMode.spec.ts) (`TC-03`, covers both Temp & Client) |
| TC-04 | Negative | Temp Create validation and API error keep form in Create mode | Equivalence Partitioning & Error Handling | PASS | `Automated (Bundled)` — [`tests/postCreateViewMode.spec.ts`](../tests/postCreateViewMode.spec.ts) (`TC-04 & TC-05`) |
| TC-05 | Negative | Client Create validation and API error keep form in Create mode | Equivalence Partitioning & Error Handling | PASS | `Automated (Bundled)` — [`tests/postCreateViewMode.spec.ts`](../tests/postCreateViewMode.spec.ts) (`TC-04 & TC-05`) |
| TC-06 | Edge | Page refresh on transitioned `/temp/:id` and `/client/:id` clears one-shot creation banner | State Transition / Boundary | PASS | `Automated (Bundled)` — [`tests/postCreateViewMode.spec.ts`](../tests/postCreateViewMode.spec.ts) (`TC-06 & TC-07`) |
| TC-07 | Edge | Browser Back/Forward navigation after Create transition does not replay stale banner | State Transition / History | PASS | `Automated (Bundled)` — [`tests/postCreateViewMode.spec.ts`](../tests/postCreateViewMode.spec.ts) (`TC-06 & TC-07`) |

### Automation Assets Added / Updated
- **Spec**: `tests/postCreateViewMode.spec.ts` (5 consolidated Playwright tests covering all 7 TCs; 100% first-run pass in `17.1s`)
- **Page Objects Reused & Extended**:
  - `pages/TempDetailPage.ts`: Added `createSuccessBanner`, `saveSuccessBanner` (reused `BaseTempFormPage` form fields, `areAllFieldsDisabled/Enabled`, `saveAndInterceptPostResponse/PutResponse`, `deleteAndInterceptResponse`, `getActiveMappedCertAndSpecialtyViaApi`)
  - `pages/ClientDetailPage.ts`: Added `duplicateEmailError` (reused `createSuccessBanner`, `saveSuccessBanner`, `areAllFieldsDisabled/Enabled`, `saveAndInterceptPostResponse/PutResponse`, `deleteAndInterceptResponse`)
  - `pages/TempPage.ts`, `pages/ClientPage.ts`, `pages/NavigationPage.ts` (reused directly without modification)
- **Test Data**: `test-data/postCreateViewModeData.ts` (reuses `addTempData` & `clientData` generators)
- **Manual QA Report**: `test-plans/CTMQ-90-manual-report.md`
