# Manual QA Verification Report — CTMQ-78

- **Executed At**: 2026-12-06T07:33:27.629Z
- **Environment**: https://ctmq-7r5p.onrender.com (Render + Neon PostgreSQL `neondb`, verified online via `npm run staging:check`)
- **Browser**: External Google Chrome (`channel: 'chrome', headless: false`, viewport `1440x900`)
- **Overall Verdict**: `PASS`
- **Summary**: 11/11 passed • 0 failed • 0 cannot verify *(0 application bugs found)*

## 1. Test Case Verification Matrix
| TC ID | Scenario | Manual Verdict | Observed Behavior / Evidence | Suggested Automation Bucket |
| :--- | :--- | :--- | :--- | :--- |
| TC-01 | Red asterisk (`*`) displayed for all 10 mandatory fields on `/temp/new` | PASS | All 10 labels (`First Name`, `Last Name`, `Cell Phone`, `Email`, `Address`, `City`, `State`, `ZIP`, `Certification`, `Specialty`) render `<span class="ml-0.5 text-red-600" aria-hidden="true">*</span>` (`oklch(0.577 0.245 27.325)`) | Bundle (UI/Visibility) |
| TC-02 | No red asterisk on 5 non-marked fields on `/temp/new` | PASS | `County`, `Status`, `Date of Birth`, `Gender`, `Marital Status` render cleanly without `*` | Bundle (UI/Visibility) |
| TC-03 | Red asterisk parity & layout on `/temp/:id` (View & Edit modes) | PASS | Verified on `/temp/6`: identical 10-mandatory `*` and 5-non-marked display in both View (`Edit`/`Delete`) and Edit (`Save`/`Cancel`) modes | Bundle (UI/Visibility) |
| TC-04 | Create Temp succeeds with all 10 mandatory fields populated | PASS | `POST /api/temps` returned `201 Created`, redirected to `/temp/6` with `RN` / `ER` persisted | Automate (Standalone) |
| TC-05 | Add Temp blocks save when Certification or Specialty is unselected | PASS | Native `required` validation blocked submit in both cases (`"Please select an item in the list."`), staying on `/temp/new` | Parameterized Loop / Standalone |
| TC-06 | Add Temp blocks save when any required text field is empty | PASS | Verified on `First Name`, `Email`, `ZIP` — native `required` validation blocked submission and remained on `/temp/new` | Parameterized Loop |
| TC-07 | Edit Temp blocks save & shows FeedbackBanner error when mandatory field cleared | PASS | Clicking `Save` in Edit mode displayed exact `[role="alert"]` errors: `"First Name is required."`, `"Email is required."`, `"Certification is required."`, `"Specialty is required."` | Parameterized Loop |
| TC-08 | Edit Temp saves cleanly when all 10 mandatory fields are valid | PASS | Updated `City` to `Dallas`, `PUT /api/temps/6` returned `200 OK`, persisted `Dallas` after full page reload | Automate (Standalone) |
| TC-09 | Backend `POST /api/temps` rejects missing/blank mandatory fields | PASS | Returned `400 Bad Request` with `"The Certification field is required."`, `"The Specialty field is required."`, `"The FirstName field is required."` | Parameterized Loop |
| TC-10 | Backend `PUT /api/temps/{id}` rejects missing/blank mandatory fields without data loss | PASS | Returned `400 Bad Request` for empty Certification, empty Specialty, and blank FirstName; `GET /api/temps/6` confirmed `city: "Dallas"` remained intact | Parameterized Loop |
| TC-11 | Backend rejects unmapped Specialty for selected active Certification | PASS | `POST` and `PUT` rejected invalid/unmapped specialty with `400 Bad Request` (Playwright spec verifies with `county` populated to isolate `ValidateCertificationAndSpecialty`) | Automate (Standalone) |

## 2. Live UI & Behavioral Ground Truth (For `script-agent`)
- **Verified Routes**: `/login`, `/` (post-login dashboard), `/temp/new`, `/temp/:id`
- **Observed Labels & Controls**:
  - Add Temp buttons: `"Logout"`, `"Save"`, `"Cancel"`
  - View Temp buttons: `"Logout"`, `"Edit"`, `"Delete"`
  - Edit Temp buttons: `"Logout"`, `"Save"`, `"Cancel"`
  - `State` control is a `<select id="state" required>` dropdown (not a text input).
  - `Certification` default option: `"Select Certification"` (`value=""`), active staging option observed: `"RN"`.
  - `Specialty` default option: `"Select Specialty"` (`value=""`), active mapped option for `RN`: `"ER"`.
  - Asterisk markup on `FieldRow`: `<span class="ml-0.5 text-red-600" aria-hidden="true">*</span>`.
- **Exact Validation / Toast Messages**:
  - Add Temp (`/temp/new`) unselected dropdown: native browser validation `"Please select an item in the list."` (`checkValidity() === false`)
  - Edit Temp (`/temp/:id`) `[role="alert"]` (`FeedbackBanner`): `"First Name is required."`, `"Email is required."`, `"Certification is required."`, `"Specialty is required."`
  - Backend 400 validation errors: `"The Certification field is required."`, `"The Specialty field is required."`, `"The FirstName field is required."`
- **Timing / DOM Quirks Observed**:
  - `State` is a `<select>` control (`selectOption` required instead of `fill`).
  - Backend DTO also requires `county` on raw `POST`/`PUT /api/temps` payloads — always include valid `county` in negative API tests to isolate the target field under test.
  - Note: Initial built-in IDE webview subagent hit an Electron runtime error (`ISOLATED_WORLD_UNAVAILABLE`); live verification was executed in external Google Chrome (`channel: 'chrome', headless: false`) per updated `manual-qa-agent` protocol.
- **Console / Network Health**: Zero unexpected `5xx` server errors (`serverErrors: []`). Only expected `401` (pre-login check) and expected `400` responses during negative API tests.

## 3. Existing Flow Regression Spot-Checks
- **Authentication & Dashboard (`/login` -> `/`)**: PASS — Authenticated cleanly as `qaengineer`, loaded `"Welcome, QA Engineer."`.
- **View/Edit Toggle (`/temp/:id`)**: PASS — Cleanly transitions between View (`Edit`/`Delete`) and Edit (`Save`/`Cancel`) modes without layout shift.

## 4. Bugs / Defects Found
- *(None — all 11 verified scenarios passed on Render staging with zero application defects.)*

## 5. Staging Test Data Cleanup
- Deleted temporary `ManualQA_*` staging Temp records (IDs `4`, `5`, `6`) via `DELETE /api/temps/:id` (all returned `HTTP 200 OK`). Staging database left clean.
