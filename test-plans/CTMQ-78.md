# Test Plan: CTMQ-78 - Enforce mandatory fields and display red asterisk (*) on Add and Edit Temp pages
**Jira Sub-task:** [QA Testing Antigravity](CTMQ-79)
**Status:** Automated & Verified (8/8 Consolidated Playwright Tests Passed in 15.2s — `tests/tempMandatoryFields.spec.ts`; 11/11 Manual QA Passed in External Chrome — `test-plans/CTMQ-78-manual-report.md`)
**Branch:** `CTMQ-78-QA-Testing`

### Summary & Objectives
Verify that all 10 mandatory fields (`First Name`, `Last Name`, `Cell Phone`, `Email`, `Address`, `City`, `State`, `ZIP`, `Certification`, `Specialty`) on Add Temp (`/temp/new`) and View/Edit Temp (`/temp/:id`) display a red asterisk (`*`) adjacent to their label, while non-marked fields (`County`, `Status`, `Date of Birth`, `Gender`, `Marital Status`) do not. Verify frontend and backend (`POST /api/temps`, `PUT /api/temps/{id}`) enforce required validation for all 10 mandatory fields—including `Certification` and `Specialty`—and preserve existing layout and data without data loss.

### Preconditions & Setup
- Authenticated as an Admin / Staffing Admin user (`qaengineer`) on the Render staging environment (`https://ctmq-7r5p.onrender.com`).
- At least one active Certification with at least one mapped active Specialty exists in Admin Masters.
- At least one existing Temp record is available (or created during test setup and automatically deleted via `cleanup.trackTemp(...)`).

### Test Scenarios & Triage Disposition

| Scenario ID | Type | Description | Triage Disposition | Testing Technique |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Positive | Red asterisk (`*`) displayed for all 10 mandatory fields on Add Temp (`/temp/new`) | `Automated (Bundled / Loop)` — `tests/tempMandatoryFields.spec.ts` (`TC-01 + TC-02`) | Equivalence Partitioning |
| TC-02 | Positive | No red asterisk on non-marked fields on Add Temp (`/temp/new`) | `Automated (Bundled / Loop)` — `tests/tempMandatoryFields.spec.ts` (`TC-01 + TC-02`) | Equivalence Partitioning |
| TC-03 | Positive | Red asterisk indicator parity & layout preservation on View/Edit Temp (`/temp/:id`) | `Automated (Bundled / Loop)` — `tests/tempMandatoryFields.spec.ts` (`TC-03`) + Manual visual verification | State Transition Testing |
| TC-04 | Positive | Create Temp succeeds with all 10 mandatory fields populated | `Automated (Standalone)` — `tests/tempMandatoryFields.spec.ts` (`TC-04`) | Equivalence Partitioning |
| TC-05 | Negative | Add Temp blocks save when Certification or Specialty is unselected | `Automated (Bundled / Loop)` — `tests/tempMandatoryFields.spec.ts` (`TC-05 + TC-06`) | Decision Table Testing |
| TC-06 | Negative | Add Temp blocks save when any required text field is empty | `Automated (Bundled / Loop)` — `tests/tempMandatoryFields.spec.ts` (`TC-05 + TC-06`) | Error Guessing |
| TC-07 | Negative | Edit Temp blocks save and displays FeedbackBanner error when any mandatory field is cleared | `Automated (Bundled / Loop)` — `tests/tempMandatoryFields.spec.ts` (`TC-07`) | State Transition Testing |
| TC-08 | Positive | Edit Temp saves cleanly when all 10 mandatory fields are valid | `Automated (Standalone)` — `tests/tempMandatoryFields.spec.ts` (`TC-08`) | Equivalence Partitioning |
| TC-09 | Negative | Backend `POST /api/temps` rejects missing or blank mandatory fields | `Automated (Bundled / Loop)` — `tests/tempMandatoryFields.spec.ts` (`TC-09 + TC-10`) | Boundary Value Analysis |
| TC-10 | Negative | Backend `PUT /api/temps/{id}` rejects missing or blank mandatory fields without data loss | `Automated (Bundled / Loop)` — `tests/tempMandatoryFields.spec.ts` (`TC-09 + TC-10`) | Boundary Value Analysis |
| TC-11 | Edge | Backend rejects unmapped Specialty for selected active Certification | `Automated (Standalone)` — `tests/tempMandatoryFields.spec.ts` (`TC-11`) | Decision Table Testing |

### Automation Assets & Execution Summary
- **Manual QA Report:** `test-plans/CTMQ-78-manual-report.md` (`11/11` passed live in external Google Chrome on Render + Neon staging, `0` bugs)
- **Spec:** `tests/tempMandatoryFields.spec.ts` — consolidated from 11 fragmented tests to **8 lean, high-signal tests** with opt-in `cleanup.trackTemp(...)` automatic teardown (`0` assertions weakened)
- **Page Objects Reused:** `pages/BasePage.ts`, `pages/BaseTempFormPage.ts`, `pages/AddTempPage.ts`, `pages/TempDetailPage.ts`
- **Test Data Updated:** `test-data/tempMandatoryFieldsData.ts` (added `apiInvalidPostCases`, `apiInvalidPutCases`, `generateUniqueEmail`)
- **Playwright Verification:** `npx playwright test tests/tempMandatoryFields.spec.ts` — **8 passed (15.2s)** against Render + Neon staging (`https://ctmq-7r5p.onrender.com`)

### Required Test Data
- **Mandatory Field Labels (10)**: `First Name`, `Last Name`, `Cell Phone`, `Email`, `Address`, `City`, `State`, `ZIP`, `Certification`, `Specialty`
- **Non-Marked Field Labels (5)**: `County`, `Status`, `Date of Birth`, `Gender`, `Marital Status`
- **Valid Temp Payload**: Unique timestamped email, valid 10-digit phone, address/city/state/ZIP, county, active Certification, and mapped active Specialty.
- **Invalid Payloads**: Missing/empty/whitespace `Certification`, `Specialty`, `FirstName`, `LastName`, and mismatched Certification/Specialty pair.
