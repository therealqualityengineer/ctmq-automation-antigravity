# Application Knowledge Base & Domain Blueprint

This living document captures the application domain model, core workflows, entity lifecycles, and business rules across the CTMQ healthcare/staffing management system.

> [!IMPORTANT]
> **Continuous Learning Rule**:
> - **PlanAgent**: Must read this file before generating test scenarios to understand entity relationships, business constraints, and cross-feature impacts. At the end of planning, update this document with any newly discovered business rules.
> - **ScriptAgent**: Must consult this file to verify expected workflows, validation states, and API payload expectations.

---

## 1. System Overview & Core User Roles
CTMQ is a healthcare staffing and facility management platform managing temps (healthcare workers/contractors), clients (facilities/hospitals), admin settings, shifts, orders, and system users.

### User Roles & Access Hierarchy
- **Admin / QA Engineer (`qaengineer`)**: Full access to all modules including `/admin` (System configuration, Status Options, Shifts, Order Types, Certifications, Specialties, General Settings) and User Management (`/users`).
- **Staffing Coordinator / Recruiter**: Manages Temps (`/temps`), Clients (`/clients`), and Shifts/Orders.
- **Client Representative**: Access restricted to facility-specific shift requests and approved temps.
- **Temp / Contractor**: Profile, certifications, and assigned shifts.

---

## 2. Application Route Map & Modules

| Module | Route | Key Entities & Capabilities | Associated Page Objects |
| :--- | :--- | :--- | :--- |
| **Authentication** | `/login` | Username/password login, session cookie storage (`.auth_cookies.json`), redirect to dashboard | `LoginPage.ts` |
| **Global Shell** | `/*` | Horizontal `PrimaryNav` (`Home \| Orders \| Long Term \| Temp \| Client \| Reports \| Accounting \| Admin`), top bar with CTMQ logo, user full name, logout, conditional `AdminSubNav` (only under `/admin`) and `AccountingSubNav` (only under `/accounting*`), full-width layout (no left sidebar), `select-none` chrome | `NavigationPage.ts`, `LayoutPage.ts` |
| **Orders** | `/orders` | Authenticated Orders page with **New** button launching **New Order** popup modal (`POST /api/orders`) supporting Active Client/Temp lookup, Job Date, Shift + Start/End auto-fill, Active Certification $\leftrightarrow$ Specialty cascade, Active `PerDiem` Order Type (with `isDefault`), and `Save & Done` / `Save & New` / `Save & Clone` / `Reset Form` actions | `NavigationPage.ts`, `OrdersPage.ts` |
| **Long Term** | `/long-term` | Authenticated minimal placeholder module (`LongTermPage`, standard heading `text-xl font-semibold text-slate-900`, no forms/tables/actions yet) | `NavigationPage.ts` |
| **Reports** | `/reports`<br>`/reports/temp-profile` | Authenticated Reports landing page with AdminPage-styled category card (`TEMP REPORTS` / `Temp`) linking to **Temp Profile** (`/reports/temp-profile`), which renders a minimal `TempProfileReportPage` placeholder (`← Back to Reports`, `<h1>Temp Profile</h1>`, `"Temp Profile report coming soon."`) inside `AppShell` while keeping the **Reports** tab active and `AdminSubNav` hidden (no report filters/tables/charts/exports or backend APIs yet) | `ReportsPage.ts`<br>`NavigationPage.ts` |
| **Accounting** | `/accounting`<br>`/accounting/timecards`<br>`/accounting/invoicing` | Authenticated Accounting module shell (`CTMQ-130`) with horizontal conditional `AccountingSubNav` (`Timecard`, `Invoicing`), `/accounting` landing page displaying AdminPage/ReportsPage-styled category cards (`TIMECARDS` / `View/Edit Time Cards` and `INVOICING` / `View/Print Invoices`), and child routes `/accounting/timecards` & `/accounting/invoicing` with `← Back to Accounting` navigation while keeping `Accounting` active in `PrimaryNav` | `AccountingPage.ts`<br>`NavigationPage.ts` |
| **Temps (Workers)** | `/temps`<br>`/temps/add`<br>`/temps/:id` | Healthcare worker profiles, contact info, SSN/tax info, status tracking, active certifications, specialties | `TempPage.ts`<br>`AddTempPage.ts`<br>`TempDetailPage.ts`<br>`BaseTempFormPage.ts` |
| **Clients (Facilities)**| `/clients`<br>`/clients/add`<br>`/clients/:id` | Healthcare facilities, billing addresses, contact persons, contracted specialties, active status | `ClientPage.ts`<br>`ClientDetailPage.ts` |
| **User Manager** | `/users`<br>`/users/add`<br>`/users/:id` | System accounts, credentials, role assignments, activation/deactivation | `UserManagerPage.ts`<br>`AddUserPage.ts`<br>`UserDetailPage.ts` |
| **Admin Settings** | `/admin` | Hub for administrative masters & configurations | `AdminPage.ts` |
| **Admin Masters** | `/admin/status-options`<br>`/admin/certifications`<br>`/admin/specialties`<br>`/admin/shifts`<br>`/admin/order-types` | Configurable master lookup tables: Status codes for Temps/Clients, certification types, medical specialties, shift schedules, and order categorization | `StatusOptionsPage.ts`<br>`CertificationsPage.ts`<br>`SpecialtiesPage.ts`<br>`ShiftsPage.ts`<br>`OrderTypesPage.ts` |

---

## 3. Core Business Rules & Entity Lifecycles

### A. Temps Lifecycle & Validation
- **Required Fields (10 Mandatory Fields)**: `First Name`, `Last Name`, `Cell Phone`, `Email`, `Address`, `City`, `State`, `ZIP`, `Certification`, and `Specialty`.
  - Both Add Temp (`/temp/new`) and View/Edit Temp (`/temp/:id`) display a red asterisk (`*`, `text-red-600`) adjacent to all 10 mandatory field labels via `FieldRow`.
  - Non-marked fields (`County`, `Status`, `Date of Birth`, `Gender`, `Marital Status`) do **not** display a red asterisk.
  - Both frontend forms and backend endpoints (`POST /api/temps`, `PUT /api/temps/{id}`) enforce required validation for all 10 fields (returning `400 Bad Request` when missing/whitespace), and validate that `Specialty` is an active specialty mapped to the selected active `Certification`.
- **Unique Constraints**: Email and SSN/Tax ID must be unique across all temps.
- **Status Lifecycle**: `Applicant` $\rightarrow$ `Interviewing` $\rightarrow$ `Active` $\rightarrow$ `On Assignment` $\rightarrow$ `Inactive` $\rightarrow$ `Terminated`.
- **Certifications & Specialties**: A temp cannot be assigned to specialized clinical shifts without active, non-expired certifications matching the shift requirements.
- **Post-Create View Mode & Action Buttons (`CTMQ-90`)**:
  - After a successful `POST /api/temps` on `/temp/new`, the app navigates directly to `/temp/:id` in read-only **View** mode displaying a one-shot `Temp created successfully.` banner (cleared from history state so page refresh and Back/Forward do not replay it).
  - **Create** (`/temp/new`) and **Edit** (`/temp/:id` while editing) modes display **only** `Save` and `Cancel` buttons (`Delete` is hidden). **View** mode (`/temp/:id`) disables all inputs and displays **only** `Edit` and `Delete` buttons.

### B. Clients Lifecycle & Validation
- **Required Fields (6 Mandatory Fields)**: `Full Name`, `Email`, `Address`, `City`, `State`, and `ZIP`.
  - Both Add Client (`/client/new`) and View/Edit Client (`/client/:id`) display a red asterisk (`*`, `text-red-600`) adjacent to all 6 mandatory field labels via `FieldRow`.
  - Non-marked fields (`County`, `Status`) do **not** display a red asterisk.
  - Both frontend forms (`AddClientPage` and `ClientEditPage`) and backend endpoints (`POST /api/clients`, `PUT /api/clients/{id}`) enforce required validation for all 6 fields (returning `400 Bad Request` when missing or whitespace-only).
- **Client Status**: `Lead` $\rightarrow$ `Active Contract` $\rightarrow$ `On Hold` $\rightarrow$ `Terminated` (or dynamic active Admin Status Options for `Client`). Only `Active` / `Active Contract` clients can request shifts.
- **Post-Create View Mode & Action Buttons (`CTMQ-90`)**:
  - After a successful `POST /api/clients` on `/client/new`, the app navigates directly to `/client/:id` in read-only **View** mode displaying a one-shot `Client created successfully.` banner (cleared from history state so page refresh and Back/Forward do not replay it).
  - **Create** (`/client/new`) and **Edit** (`/client/:id` while editing) modes display **only** `Save` and `Cancel` buttons (`Delete` is hidden). **View** mode (`/client/:id`) disables all inputs and displays **only** `Edit` and `Delete` buttons.

### C. Admin Master Configurations (Status Options, Certifications, Specialties, Shifts, Order Types)
- **Status Options**: Can be tagged specifically for `Client` or `Temp`. Creating a duplicate status code/name within the same target type is blocked with a validation toast/error dialog. Baseline `Active` and `Inactive` status options are seeded for both `Temp` and `Client`.
- **Dynamic Status Dropdowns & Validation (Temp & Client)**:
  - Temp and Client create/edit pages dynamically populate their Status dropdowns from active Admin Status Options (`GET /api/admin/status-options?entityType=<Temp|Client>&status=Active` or `isActive=true`), ordered by `DisplayOrder`, then `Name`.
  - Default initial selection on creation is `"Active"` when present in active options.
  - Inactive status options (`IsActive == false`) are excluded from create/edit dropdowns; however, existing records retaining a previously assigned (now inactivated) status continue to display that status in view/edit without data loss.
  - Backend `POST`/`PUT` endpoints for Temps and Clients dynamically validate submitted `Status` against active `status_options` for the matching `entityType`, returning `400 Bad Request` for unrecognized, inactive, or cross-entity statuses while preserving unchanged status on updates.
- **Deletions & Dependency Guards**:
  - Delete functionality (UI Delete button + REST `DELETE` endpoints) is implemented across Temps (`/api/temps/:id`), Clients (`/api/clients/:id`), Users (`/api/admin/users/:id`), and all 5 Admin Master modules: Certifications (`/api/admin/certifications/:id`), Specialties (`/api/admin/specialties/:id`), Shifts (`/api/admin/shifts/:id`), Order Types (`/api/admin/order-types/:id`), and Status Options (`/api/admin/status-options/:id`).
  - **Referential Integrity Guards**:
    - Admin master entities (`Certification`, `Specialty`, `Shift`, `OrderType`, `StatusOption`) **cannot be deleted** if linked to existing records (returns `409 Conflict` with descriptive entity message rendered in `FeedbackBanner`, and closes `ConfirmDeleteModal`):
      - **Shifts (`CTMQ-91`)**: Blocked if referenced by `orders.shift_option_id` and/or `long_term_orders.shift_option_id` (`"Shift '<Name>' is already linked to existing Orders [and Long Term Orders] and cannot be deleted."`).
      - **Order Types (`CTMQ-91`)**: Blocked across both `PerDiem` and `LongTerm` tabs if referenced by `orders.order_type_id` and/or `long_term_orders.order_type_id` (`"Order Type '<Name>' is already linked to existing Orders [and Long Term Orders] and cannot be deleted."`).
      - **Status Options (`CTMQ-91`)**: Blocked independently per `EntityType` — `Client` options check case-insensitive trimmed `clients.status` (`"Status Option '<Name>' is already linked to existing Clients and cannot be deleted."`), and `Temp` options check case-insensitive trimmed `temps.status` (`"Status Option '<Name>' is already linked to existing Temps and cannot be deleted."`).
      - **Certifications (`CTMQ-92`)**: Blocked if referenced by `temps.certification`, `orders.certification`, and/or `long_term_orders.certification` via case-insensitive, trimmed comparison (`"Certification '<Name>' is already linked to existing Temps[, Orders][, and Long Term Orders] and cannot be deleted."`). When unlinked, permanently deletes the Certification (`200 OK`, `"Certification deleted successfully."`) and removes its name from `Specialty.CertificationMapping` on any mapped Specialties.
      - **Specialties (`CTMQ-92`)**: Blocked if referenced by `temps.specialty`, `orders.specialty`, and/or `long_term_orders.specialty` via case-insensitive, trimmed comparison (`"Specialty '<Name>' is already linked to existing Temps[, Orders][, and Long Term Orders] and cannot be deleted."`). When unlinked, permanently deletes the Specialty (`200 OK`, `"Specialty deleted successfully."`) and removes its name from `Certification.MappedSpecialties` on any mapped Certifications.
      - **Row Delete UX (`CTMQ-91`, `CTMQ-92`)**: Individual **Actions** -> **Delete** buttons call `e.stopPropagation()` so row-click Edit modal does not trigger; deleting the last item on a page `> 1` steps pagination back by one page; loading/error/empty rows span all 4 columns on Certifications and Specialties (`colSpan={4}`).
    - `Temp` and `Client` records linked to Orders / Long-Term Orders **cannot be deleted** (Delete button disabled or blocked with a dependency message).
    - Standalone/unlinked records created by automated tests should be cleaned up selectively per test via the opt-in `cleanup` fixture (`utils/testCleanup.ts`) in reverse dependency order (LIFO).
- **Page Heading & Typography Standard**:
  - All Admin General Settings configuration views (`/admin/shifts`, `/admin/order-types`, `/admin/status-options`, `/admin/specialties`, `/admin/certifications`) must render a single semantic primary heading (`<h1>` with `text-xl font-semibold text-slate-900`) identifying the active configuration module.
  - Headings must persist across sub-tab navigation (e.g., entity tabs in Status Options, category tabs in Order Types) and maintain responsive alignment without collision with Add action buttons or filter search inputs.
- **Certifications & Specialties Bidirectional Mapping**:
  - Certifications (`/admin/certifications`) and Specialties (`/admin/specialties`) maintain a Many-to-Many bidirectional correlation.
  - Mapped specialties configured on a certification record must immediately reflect under `MAPPED SPECIALTIES` in `/admin/certifications` and reciprocally under `CERTIFICATION MAPPING` in `/admin/specialties`.
  - When no mapping exists, both tables display a fallback hyphen (`-`).
  - Association and dissociation (unmapping) operations on either view must remain synchronized across both configuration tables and backend persistence.

### D. User Management Lifecycle & Validation (`/admin/users`)
- **Required Fields & Indicators (`*`)**:
  - On **Add User** (`/admin/users/new`): 5 mandatory fields (`Full Name`, `User Name`, `E-Mail`, `Password`, `Confirm Password`) display a red asterisk (`*`, `text-red-600`) via `FieldRow`.
  - On **View/Edit User** (`/admin/users/:id`): 3 mandatory fields (`Full Name`, `User Name`, `E-Mail`) display a red asterisk (`*`, `text-red-600`) in both View and Edit modes.
- **Uniform Optional `Title`**:
  - `Title` is optional on both Add User and View/Edit User (no mandatory `*` indicator and no HTML `required` attribute).
  - Creating or updating a user with an empty/whitespace `Title` succeeds (`201 Created` / `200 OK`) and normalizes `title` to `null` in persistence.
- **Validation Feedback & Guards**:
  - Missing required fields on Add User or Edit User block submission and surface validation feedback in **both** the top `FeedbackBanner` and inline beneath the offending field(s).
  - On Add User, mismatched **Password** and **Confirm Password** blocks submission and displays `"Password and Confirm Password must match."` in both the top `FeedbackBanner` and inline beneath `Confirm Password`; typing in either password field clears the mismatch error.
  - Duplicate `userName` or `email` returns `409 Conflict`; self-deactivation and self-deletion guards remain enforced.

### E. Orders Lifecycle & Creation (`/orders`, `POST /api/orders`)
- **Trigger & Modal Shell**: `/orders` displays a **New** button that opens the **New Order** popup modal (and clicking an existing order opens **Edit Order**), and `/long-term` opens the **New Long Term Order** popup modal via the shared `OrderFormModal` shell. Per **CTMQ-97**, the modal renders a **single top action bar** directly beneath the modal header containing the 4 action buttons (`Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`) plus a Close control, with **no duplicate bottom action bar** or footer container below the `overflow-y-auto` form body inside `max-h-[90vh]`.
- **Required Fields (8 Mandatory Fields with red `*`)**: `Client`, `Job Date`, `Shift`, `Start`, `End`, `Certification`, `Specialty`, and `Type` (`Order Type`). `Temp Name` is optional (no asterisk) to support open/unfilled orders (`temp_id = NULL`).
- **Active-Only Lookups**: Client and Temp lookup controls support typing + `Enter` / `Search`, `Browse` (all Active), and `Clear`, backed by active-only filtering on `GET /api/clients?status=Active` and `GET /api/temps?status=Active`. Inactive clients/temps never appear and are rejected with `400 Bad Request` by `POST /api/orders`.
- **Dynamic Master Integrations**:
  - `Shift` loads from `GET /api/admin/shifts` and auto-populates editable `Start`/`End` times from the selected shift's `startTime`/`endTime`.
  - `Certification` loads Active certifications (`GET /api/admin/certifications?status=Active`); `Specialty` dynamically filters to Active specialties mapped to the selected Certification and clears unmapped selections when Certification changes.
  - `Type` loads Active `PerDiem` order types (`GET /api/admin/order-types?category=PerDiem`, excluding `Hidden` and `LongTerm`) and defaults to the `isDefault` active `PerDiem` option (restored on `Reset Form` / `Save & New`).
- **Save Action Semantics**: `Save & Done` persists (`201 Created`) and closes modal; `Save & New` persists, keeps modal open, and resets to defaults; `Save & Clone` persists, keeps modal open with all entered values pre-filled; `Reset Form` restores defaults without saving or closing.
- **Persistence & Auth**: `[Authorize]` `POST /api/orders` returns `401` when unauthenticated, `400` JSON on invalid/inactive/unmapped references, and persists to the `orders` table (`id`, `client_id`, `temp_id`, `job_date`, `shift_option_id`, `start_time`, `end_time`, `certification`, `specialty`, `order_type_id`, `created_at`, `updated_at`).
- **Orders List, Search, Pagination & Edit Popup (`/orders`, `GET /api/orders`, CTMQ-96, CTMQ-106)**:
  - `/orders` displays created Per Diem orders in a full-width list matching `/temps` and `/clients` (centered `FeedbackBanner`, `+ New` / `New` button, `Orders` heading, Search form, responsive table with 9 columns in exact order: `Order ID`, `Status`, `Client`, `Temp`, `Job Date`, `Shift`, `Certification`, `Specialty`, `Order Type`, and pagination footer `Page X of Y (N total)` at `20` items/page). Loading, error, and empty (`No records found.`) state rows use `colSpan="9"`.
  - **Order Status Column & Badges (`CTMQ-106`)**:
    - Persisted `orders.status` (`varchar(20)`, `NOT NULL`) holds canonical values `Open`, `Filled`, or `Voided` (returned as `status` in `OrderDetailDto` for `GET`, `POST`, and `PUT /api/orders`).
    - Rendered inside the `Status` column immediately between `Order ID` and `Client` as a compact color-coded pill/badge with `title` and `aria-label` hover tooltips:
      - `Open` (`tempId == null`, not voided): text `O`, green badge (`bg-green-100 text-green-700`), tooltip `Open`.
      - `Filled` (`tempId != null`, not voided): text `F`, blue badge (`bg-blue-100 text-blue-700`), tooltip `Filled`.
      - `Voided` (soft-marked): text `V`, red badge (`bg-red-100 text-red-700`), tooltip `Voided`.
    - **Automatic Sync & Void Lifecycle (`CTMQ-106`, `CTMQ-107`)**: `POST /api/orders` and `POST /api/long-term-orders` set `Filled` when `tempId != null` and `Open` when `tempId == null`. `PUT /api/orders/{id}` and `PUT /api/long-term-orders/{id}` transition `Open` ↔ `Filled` whenever Temp is assigned/cleared on non-voided orders, while blocking edits to `Voided` orders with `400 Bad Request` (`"Voided orders cannot be edited."`).
    - **Order Modal Status Box & Void Order Action (`CTMQ-107`)**: In the shared `OrderFormModal`, opening any saved order (`editingOrderId !== null`) renders a compact bordered bold status box at the bottom-right (`Status: Open`, `Status: Filled`, or `Status: Voided` — never `"Open Order"`). This box is hidden in Create mode (`New Order` / `New Long Term Order`) and hidden when transitioning from Edit to Create via `Save & New` or `Save & Clone`. Non-voided saved orders expose a **Void Order** action gated by a confirmation dialog; confirming calls `POST /api/orders/{id}/void` or `POST /api/long-term-orders/{id}/void` (`200 OK`, `400` if already voided, `404` if missing, `401` if unauthenticated), immediately updates the modal box to `Status: Voided`, shows a success `FeedbackBanner`, and refreshes the underlying list table. Opening a `Voided` order disables editing/saving (`Save & Done`, `Save & New`, `Reset Form`, and form inputs) and hides/disables `Void Order` while keeping `Close` functional.
    - **Status Searchability (`CTMQ-107`)**: Both `GET /api/orders?search=` and `GET /api/long-term-orders?search=` match `status` (`Open`, `Filled`, `Voided`) case-insensitively in addition to ID, client, temp, certification, and specialty.
  - Orders are sorted strictly descending by unique numeric `orders.id` (`ORDER BY id DESC`), latest first. Unassigned orders (`tempId = null`) render cleanly in the `Temp` column.
  - `GET /api/orders?search=&page=&pageSize=` (`[Authorize]`, `401` unauthenticated) supports trimmed case-insensitive search across `Order ID`, `Client`, `Temp`, `Certification`, and `Specialty`, clamps `page >= 1` and `pageSize` to `1..100` (default `20`), and resets to page 1 on search.
  - Auto-refreshes the Orders table after creating orders via `Save & Done`, or closing the modal after `Save & New` / `Save & Clone`.
  - **Clickable Blue Order ID Link**: Clicking an order's blue `Order ID` link opens the shared Order popup modal pre-filled with that order's existing data in editable mode with all standard action buttons (`Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`, and `Close`). Order deletion and `/long-term` list view remain deferred to separate tickets.

### F. Long Term Orders Creation (`/long-term`, `POST /api/long-term-orders`, CTMQ-87)
- **Trigger & Modal Shell**: `/long-term` displays a **New** button that opens the **New Long Term Order** popup modal using the shared `OrderFormModal` shell (single top action bar per **CTMQ-97**: `Save & Done`, `Save & New`, `Save & Clone`, `Reset Form`, plus `Close` button; no duplicate bottom bar).
- **Required Fields (9 Mandatory Fields with red `*`)**: `Client`, `Start Date`, `End Date`, `Shift`, `Start`, `End`, `Certification`, `Specialty`, and `Type` (`Order Type`). `Temp Name` is optional (no asterisk, `temp_id = NULL` for open/unfilled orders). Single `Job Date` is replaced by `Start Date` and `End Date`, with client-side and server-side validation enforcing `End Date >= Start Date`.
- **Dynamic Master Integrations**:
  - Active-only Client & Temp lookup controls (`Search`, `Enter`, `Browse`, `Clear`, "No matches").
  - `Shift` loads from `GET /api/admin/shifts` and auto-populates editable `Start`/`End` times.
  - `Certification` loads Active certifications (`GET /api/admin/certifications?status=Active`); `Specialty` dynamically filters to Active specialties mapped to the selected Certification and clears unmapped selections on Certification change.
  - `Type` loads Active `LongTerm` order types (`GET /api/admin/order-types?category=LongTerm`, excluding `Hidden` and `PerDiem`) and defaults to the `isDefault` active `LongTerm` option (restored on `Reset Form` / `Save & New`).
- **Persistence & Auth**: `[Authorize]` `POST /api/long-term-orders` returns `401` when unauthenticated, `400` JSON on invalid/inactive/unmapped references or `endDate < startDate`, and persists to the additive `long_term_orders` table (`id`, `client_id`, `temp_id`, `start_date`, `end_date`, `shift_option_id`, `start_time`, `end_time`, `certification`, `specialty`, `order_type_id`, `created_at`, `updated_at`).
- **Long Term Orders List, Status, Search, Pagination & Edit Popup (`/long-term`, `GET /api/long-term-orders`, `GET /api/long-term-orders/{id}`, `PUT /api/long-term-orders/{id}`, `POST /api/long-term-orders/{id}/void`, CTMQ-105, CTMQ-107, CTMQ-108)**:
  - `/long-term` renders the standard full-width `AppShell` list layout matching `/orders` (centered `FeedbackBanner`, centered `+ New` button, `Long Term Orders` heading, Search form + `Search` button, responsive table with 10 columns in exact order: `Long Term Order ID`, `Status`, `Client`, `Temp`, `Job Start Date`, `Job End Date`, `Shift`, `Certification`, `Specialty`, `Order Type`, and pagination footer `Page X of Y (N total)` at `20` items/page with `Previous`/`Next` disabled at bounds; no out-of-scope status filter dropdown). Loading, empty, and error state rows span all columns (`colSpan="10"`).
  - `long_term_orders.status` (`varchar(20)`, `NOT NULL`, default `'Open'`) tracks canonical `Open`, `Filled`, or `Voided` states returned in `LongTermOrderDetailDto` across `GET`, `POST`, `PUT`, and `POST .../void`. Per **CTMQ-108**, the `Status` column sits immediately between `Long Term Order ID` and `Client` and renders the exact same compact color-coded pill badges with `title` and `aria-label` tooltips as `/orders`: green `O` (`bg-green-100 text-green-700`, `Open`), blue `F` (`bg-blue-100 text-blue-700`, `Filled`), and red `V` (`bg-red-100 text-red-700`, `Voided`).
  - `Job Start Date` and `Job End Date` render formatted as `MM/DD/YYYY`; unassigned Temps (`tempId = null`) render as `—`. Rows sort strictly descending by `long_term_orders.id` (`ORDER BY id DESC`).
  - `GET /api/long-term-orders?search=&page=&pageSize=` (`[Authorize]`, `401` unauthenticated) clamps `page >= 1` (default `1`) and `pageSize` to `1..100` (default `20`), and supports trimmed, case-insensitive search across `Long Term Order ID`, `Status` (`Open`, `Filled`, `Voided`), Client `FullName`, Temp `FirstName` / `LastName` / `"First Last"` / `"Last, First"`, `Certification`, and `Specialty` (resetting to Page 1 on submit).
  - **Clickable Blue Long Term Order ID Link**: Clicking a row's `Long Term Order ID` opens the shared modal in edit mode (`Edit Long Term Order #<id>`), refreshes via `GET /api/long-term-orders/{id}`, and updates via `PUT /api/long-term-orders/{id}` with create-parity validation (`400` on invalid date range / inactive / unmapped / non-`LongTerm` type; `404` `{ message: "Long term order not found." }` if missing):
    - **Save & Done**: updates in-place, closes modal, shows `FeedbackBanner`, refreshes list.
    - **Save & New**: updates in-place, refreshes list, transitions to `New Long Term Order` with cleared fields and default `LongTerm` Order Type + inline success.
    - **Save & Clone**: updates in-place, refreshes list, transitions to `New Long Term Order` retaining form values + inline success.
    - **Reset Form**: restores fields to the loaded Long Term order's original values while editing.
  - Creating a new Long Term order via `+ New` auto-refreshes the list and resets to Page 1 so newly created order(s) appear immediately at the top. Deleting Long Term orders remains out of scope.
  - **In-Modal `Orders` Button & `Orders` View (CTMQ-109)**:
    - When editing an existing non-voided (`Open` or `Filled`) Long Term Order on `/long-term` (`mode === 'longTerm'`, `editingOrderId !== null`, `!isVoided`), the top action bar renders an **`Orders`** button immediately to the right of **`Reset Form`** (disabled while saving/voiding/loading).
    - Strictly absent in `New Long Term Order` (create mode), hidden when switching to create mode via **`Save & New`** or **`Save & Clone`**, hidden for **`Voided`** Long Term Orders (including immediately upon voiding via `Void Order`), and never rendered on Per Diem `/orders` modals (neither New nor Edit).
    - Clicking **`Orders`** switches the **same popup modal** in-place (URL stays `/long-term`, `#order-form-modal-title` updates to `Orders`), rendering a **`Back`** button (returns cleanly to `Edit Long Term Order #<id>` preserving loaded form state and bottom-right status box), retaining the Close (`X`) button (which closes and resets internal view back to `'form'`), and displaying a clickable link `Create a Shift for LT Order #<id>`.
  - **Linked Shift Orders Creation & Listing from Long Term Order's `Orders` View (CTMQ-110)**:
    - **Database Schema**: Additive nullable column `orders.long_term_order_id` (`bigint`, FK to `long_term_orders(id)` with `ON DELETE RESTRICT`, indexed via `ix_orders_long_term_order_id`). Standalone Per Diem orders store `NULL`; linked shifts store the parent Long Term Order ID.
    - **API (`OrdersController`, `[Authorize]` -> `401` unauthenticated)**:
      - `OrderDetailDto` exposes `longTermOrderId: number | null` across `GET /api/orders`, `GET /api/orders/{id}`, `POST /api/orders`, `PUT /api/orders/{id}`, and `POST /api/orders/{id}/void`.
      - `GET /api/orders?longTermOrderId=<id>` filters strictly to `o.LongTermOrderId == longTermOrderId` sorted by `Id DESC`; omitting `longTermOrderId` returns both standalone and linked orders for the main `/orders` list.
      - `POST /api/orders` accepts optional `longTermOrderId`; when provided, validates parent LT Order exists (`400`), is not `Voided` (`400`), and `jobDate` is within `[ltOrder.StartDate, ltOrder.EndDate]` (`400`), deriving `Open`/`Filled` status from `tempId`.
      - `PUT /api/orders/{id}` preserves existing `LongTermOrderId` (immutable) and enforces parent `[StartDate, EndDate]` on `jobDate` when linked (`400` if out of range).
    - **UI Workflow**:
      - Clicking `Create a Shift for LT Order #<id>` opens the Per Diem `New Order` form pre-filled from parent LT Order: `Client`, `Temp` (pre-filled only when parent LT Order is `Filled`, blank when `Open`), `Job Date` (= parent `Start Date`, with HTML `min`/`max` + inline validation to `[Start Date, End Date]`), `Shift`, `Start`/`End` times, `Certification`, `Specialty`, and default active `Per Diem` Order Type (all editable).
      - `Save & Done` persists with `longTermOrderId`, closes the order form, returns to parent LT Order's `Orders` view, shows a success `FeedbackBanner`, and refreshes the 9-column linked table (`Order ID`, `Status` `O`/`F`/`V`, `Client`, `Temp`, `Job Date`, `Shift`, `Certification`, `Specialty`, `Order Type`; empty state: `"No shifts created for this long term order yet."`).
      - `Reset Form` and `Save & New` restore parent LT Order pre-filled defaults while keeping `longTermOrderId`; `Save & Clone` retains edited values with `longTermOrderId`; `Close (X)` returns to and refreshes the parent `Orders` view.
      - Clicking a linked `Order ID` opens `Edit Order #<orderId>` retaining parent LT date-range validation and edit/void support, returning to and refreshing the `Orders` view on `Save & Done` or `Close`.

### G. Accounting — Rate Cards (Rate Groups) Publish Workflow & Timecard Versioning (`/accounting/rate-groups/:id`, `CTMQ-146`)
- **Draft vs. Published Snapshots**:
  - Working Rate Group tables (`rate_groups`, `rate_group_certifications`, `rate_group_specialty_rows`, `rate_group_rate_cells`) store the editable draft copy.
  - `rate_groups` tracks `published_version` (int, default `0`), `published_at_utc` (nullable UTC timestamp), and `has_unpublished_changes` (bool, default `false`).
  - `rate_group_published_versions` keyed by `(rate_group_id, version_number)` stores immutable snapshots of each published version (`1, 2, 3, ...`), including Weekend Period settings (`weekend_start_day`, `weekend_start_shift`, `weekend_end_day`, `weekend_end_shift`), Certifications, Specialty rows (including default `"No Selections"` rows), and Shift (`1`, `2`, `3`) / DayType (`WeekDay`, `WeekEnd`) / RateType (`RegPay`, `RegBill`, `OtBill`, `DoubleBill`, `OtherBill`, `OnCallPay`, `OnCallBill`) rates.
  - Newly created or cloned Rate Groups always start unpublished (`publishedVersion = 0`, `publishedAtUtc = null`).
- **Publish & Read Endpoints (`[Authorize]`)**:
  - `POST /api/accounting/rate-groups/{id}/publish` (`401` unauthenticated, `404` missing) atomically captures the current saved draft snapshot, increments `published_version`, sets `published_at_utc = DateTime.UtcNow`, sets `has_unpublished_changes = false`, and returns `RateGroupDetailDto`.
  - Draft save endpoints (`PUT /api/accounting/rate-groups/{id}`, `POST/DELETE .../certifications`, `POST/PUT/DELETE .../specialty-rows`, `PUT .../rates`) mutate only draft tables and set `has_unpublished_changes = true` when published (`published_version > 0`) without altering published snapshots.
  - `GET /api/accounting/rate-groups` and `GET /api/accounting/rate-groups/{id}` expose `publishedVersion`, `publishedAtUtc`, and `hasUnpublishedChanges`.
- **Client Assignment & Timecard Calculation**:
  - All saved Rate Groups (published or unpublished) remain selectable and assignable on Client detail (`AssignRateGroupModal` / `PUT /api/clients/{id}/rate-group`).
  - `GET /api/accounting/timecards/order/{orderId}` (`TimecardRateCalculator`) resolves Weekend Period boundaries and `RegPay`/`RegBill` rates **exclusively** from the latest published snapshot.
  - If the Client's assigned Rate Group has never been published (`publishedVersion == 0`), all Pay/Bill rates default to `0.00`, API returns `rateMatchSource = "NotPublished"` and `rateGroupPublishedVersion = null`, and `TimecardPopupModal` renders a non-blocking not-published notice.
  - Once published (`v1`, `v2`, ...), Timecards strictly use the latest published version and display it (e.g., `v1`), ignoring any subsequent saved draft edits until re-published.
- **UI Controls (`RateGroupDetailPage`)**:
  - Top of `/accounting/rate-groups/:id` shows `"Publish this rate card"` link/action, current status (`Not Published` or `v1`, `v2`, ... + timestamp), `Unpublished changes` indicator when draft edits exist after publishing, and a confirmation `FeedbackBanner` on publish.

---

## 4. Test Environment, Data & State Dependencies
- **Target Environment (Staging Only)**: All QA testing runs against the deployed **Render (single-container SPA + ASP.NET Core API)** + **Neon PostgreSQL (`ctmq-qa` / `neondb`)** staging environment configured in `.env` (`URL` / `BASE_URL` and `DATABASE_URL`). Localhost is reserved for development and is blocked by `utils/envConfig.ts`.
- **Render & Neon Cold Start**: Both Render free tier and Neon free compute spin down after ~10–15 minutes of inactivity. `utils/globalSetup.ts` wakes the staging URL prior to test execution.
- **Database Verification (STRICTLY READ-ONLY — Permanent Policy)**: Direct SQL table checks against Neon staging use `utils/dbClient.ts` (`DATABASE_URL` in gitignored `.env`) strictly for **read-only `SELECT` verification** (`assertReadOnlySql` + `BEGIN TRANSACTION READ ONLY`). The automation framework and agents are permanently forbidden from executing `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `DROP`, `ALTER`, or any other DB mutation/DDL. All create, modify, and delete/cleanup operations MUST happen exclusively through the application UI or available official backend API endpoints.
- **Authentication**: All authenticated tests use `.auth_cookies.json` seeded via custom fixtures (validated against the staging hostname) to bypass repetitive manual UI login.
- **Shared Form Components**: Temp Creation (`AddTempPage`) and Temp Details (`TempDetailPage`) share core form controls inherited from `BaseTempFormPage`.
- **Dynamic Entities**: Generated test entities (temps, clients, custom statuses) must use unique timestamped or random suffixes (`utils/`) to prevent conflict during parallel or consecutive test execution.
