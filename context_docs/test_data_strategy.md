# Practical QA Test Data Strategy & Canonical Defaults

This document codifies real-world QA tester judgment for **test data design** across `script-agent`, `qa-orchestrator-agent`, `manual-qa-agent`, and `triage-agent`.

> [!IMPORTANT]
> **Core Principle — Think Like a Senior QA Tester**:
> Never blindly create fresh master/reference records (Certifications, Specialties, Status Options, Shifts, Order Types) for every test. Separate **shared canonical reference data (reuse)** from **transactional test records (create fresh per test)**, and **never mutate or delete protected baseline rows**.

---

## 1. The 3-Tier Entity Lifecycle Policy

Every entity required by a test scenario falls into one of three tiers:

| Tier | Entities | Default Rule | Exception (When to Create Fresh) |
| :--- | :--- | :--- | :--- |
| **Tier 1 — Canonical Reference / Master Data** | **Certifications**, **Specialties**, **Status Options**, **Shifts**, **Order Types** | **REUSE** the approved canonical default from `test-data/defaultEntities.ts` (via `apiSeeder` lookup resolvers). Zero unnecessary lookup creation. | Create an isolated throwaway lookup **only** when the test specifically verifies that lookup's CRUD, Inactive/Hidden filtering, custom cert↔specialty mapping, or `409 Conflict` protected-delete behavior. |
| **Tier 2 — Transactional / Isolated Entities** | **Temp**, **Client**, **Order**, **Long-Term Order**, **User** | **CREATE FRESH** per test (prefer `apiSeeder` + opt-in `cleanup` LIFO teardown) built on top of Tier 1 canonical defaults, ensuring parallel Playwright workers never collide. | Reuse an existing record only for strictly read-only list/pagination/search verifications that never mutate state. |
| **Tier 3 — Protected System Baselines** | Admin login account, canonical defaults (`RN`, `ER`, `8D`, `Per Diem`, `Travel`, `Active`, `Inactive`) | **IMMUTABLE** — never edit, rename, deactivate, or delete these rows in any automated or manual test. | **No exceptions.** Any test covering edit, deactivate, or delete of a master lookup must create its own uniquely tagged throwaway lookup record first. |

> **Parallel Safety Golden Rule**: *Consumers reuse canonical defaults; mutators create isolated throwaway records.*

---

## 2. Approved Canonical Defaults Registry (`test-data/defaultEntities.ts`)

All agents and `api/AdminLookupApi.ts` / `api/ApiSeeder.ts` must resolve against these approved staging baselines first before falling back:

| Entity | Canonical Default Value | Staging Baseline Details | API Resolver |
| :--- | :--- | :--- | :--- |
| **Certification** | `RN` | `status = Active`, mapped to `ER` | `apiSeeder.getActiveMappedCertAndSpecialty()` |
| **Specialty** | `ER` | `status = Active`, `certificationMapping = RN` | `apiSeeder.getActiveMappedCertAndSpecialty()` |
| **Temp Status** | `Active` | `entity_type = Temp`, `is_active = true` | `defaultEntities.tempStatus` |
| **Client Status** | `Active` | `entity_type = Client`, `is_active = true` | `defaultEntities.clientStatus` |
| **Shift** | `8D` | `07:00` – `15:00`, `is_default = true` | `apiSeeder.getActiveShiftAndOrderTypes()` |
| **Per Diem Order Type** | `Per Diem` | `category = PerDiem`, `status = Active`, `is_default = true` | `apiSeeder.getActiveShiftAndOrderTypes()` |
| **Long Term Order Type** | `Travel` | `category = LongTerm`, `status = Active`, `is_default = true`, `shift_order_type_default = Per Diem` | `apiSeeder.getActiveShiftAndOrderTypes()` |

---

## 3. Practical "Reuse vs. Create Fresh" Decision Matrix

Use this matrix during **Step 2.6 (Test Data & Prerequisite Plan)** before writing any automation code or running manual verification:

| Scenario Under Test | Certification & Specialty | Status Option | Shift & Order Type | Client & Temp | Target Entity Under Test |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Create / Edit / Void Per Diem Order** | **Reuse** `RN` + `ER` | **Reuse** `Active` | **Reuse** `8D` + `Per Diem` | **Create Fresh** (API) | **Create / Edit** via UI or API per TC |
| **Create / Edit / Void Long-Term Order & Linked Shifts** | **Reuse** `RN` + `ER` | **Reuse** `Active` | **Reuse** `8D` + `Travel` / `Per Diem` | **Create Fresh** (API) | **Create / Edit** via UI or API per TC |
| **Add / Edit / View Temp** | **Reuse** `RN` + `ER` | **Reuse** `Active` | N/A | **Create Fresh** Temp | **Create / Edit** Temp via UI |
| **Add / Edit / View Client** | N/A | **Reuse** `Active` | N/A | **Create Fresh** Client | **Create / Edit** Client via UI |
| **Inactive Cert/Specialty/Status Exclusion Test** | **Create Fresh** Inactive throwaway lookup | **Create Fresh** Inactive throwaway status (if testing custom status) | N/A | **Create Fresh** Temp/Client if needed | Verify excluded in dropdown / `400` on API |
| **Certification ↔ Specialty Mapping Change / Cascade Test** | **Create Fresh** throwaway Cert + Specialty pair (never modify `RN`/`ER`) | N/A | N/A | N/A | Verify mapping & cascade; delete via `cleanup` |
| **Admin Lookup CRUD / Delete / `409` Dependency Guard** | **Create Fresh** throwaway lookup (never touch `RN`/`ER`/`8D`/`Per Diem`/`Travel`/`Active`) | **Create Fresh** throwaway status option | **Create Fresh** throwaway shift / order type | **Create Fresh** linked Temp/Client/Order if testing `409` | Verify CRUD / delete / `409`; clean up child-first (LIFO) |

---

## 4. New / Unknown Entity Resolution Protocol (Self-Resolve First → Else Ask User)

Applies equally in **both** standalone `script-agent` (`Write test {Ticket}`) and orchestrated `qa-orchestrator-agent` (`Implement Test {Ticket}`):

Whenever a ticket requires a prerequisite entity or lookup **not yet listed in `test-data/defaultEntities.ts`**:

1. **Step 1 — Attempt Unambiguous Self-Resolution First**:
   - Inspect `context_docs/application_knowledge.md`, `test-plans/{Ticket}-manual-report.md`, and live staging API/UI for the new entity:
     - **Case A (Explicit System Default Exists)**: The entity has an explicit `isDefault: true` row, or a single unambiguous active baseline row (e.g., `Active` / `Standard`) on staging.
     - **Case B (Clearly Transactional — Tier 2)**: The entity is a user-created transactional record (e.g., an Invoice, Timesheet, or Portal Request) that must be isolated per test to avoid parallel collisions.
   - If unambiguously resolved (Case A or B): proceed without interrupting the user, record the decision in the Step 2.6 Data Strategy Table, and (for Case A) persist the new canonical default in `test-data/defaultEntities.ts` and this document.
2. **Step 2 — Pause & Ask the User (When Ambiguous or Missing)**:
   - If staging has **multiple active non-default options** (no `isDefault` flag), **zero active rows**, or it is **unclear** whether the entity should be reused as a shared default vs. created fresh per test:
   - **Pause immediately** (even inside `qa-orchestrator-agent` — this is an explicitly permitted clarification gate) and ask the user:
     - Name the newly encountered entity
     - List the active options observed on staging (if any)
     - Recommend either reusing a specific option as a canonical default or creating a fresh record per test, and ask for confirmation
3. **Step 3 — Persist Learned Knowledge Forever**:
   - Once the user confirms, immediately add the entity to `test-data/defaultEntities.ts` (and `protectedBaselines` if Tier 1), document it in Section 2 of `context_docs/test_data_strategy.md`, and run `npm run index:sync` so all future runs reuse that knowledge automatically.

---

## 5. Strict Cleanup, Runtime Baseline Protection & Read-Only DB Compliance

- **STRICT DO-NOT-DELETE GUARD ON CANONICAL TIER 1/3 BASELINES**:
  - `RN` (`#1`), `ER` (`#1`), `8D` (`#1`), `Per Diem` (`#1`), `Travel` (`#2`), `Active` (`#1`/`#3`), and `Inactive` (`#2`/`#4`) are permanently usable shared baselines across **both** `script-agent` and `manual-qa-agent`.
  - Never edit, deactivate, hide, rename, or delete them in any automated or manual test.
  - `utils/testCleanup.ts` enforces a runtime safeguard (`isProtectedBaselineId` + `isProtectedBaseline` from `test-data/defaultEntities.ts`) that refuses to track or delete protected baselines even if mistakenly passed to `cleanup.track(...)`.
- **Never Leave Saved or Voided Orders Linked to Throwaway Lookups**:
  - Because `DELETE /api/orders/:id` and `DELETE /api/long-term-orders/:id` are not yet implemented and `Voided` orders reject `PUT` edits (`400`), **never void an Order or Long-Term Order while linked to a throwaway lookup**.
  - Whenever a test must persist an editable Order or Long-Term Order using a throwaway lookup (for example, verifying `Save & New` / `Save & Clone` reset behavior with an alternate Order Type), register `cleanup.registerPreTeardown(...)` to reassign that Order/Long-Term Order back to canonical defaults (`RN`, `ER`, `8D`, `Per Diem` / `Travel`) via `PUT` **before** `cleanup` runs `DELETE /api/admin/.../:id`.
- **Only track records created by the test itself**: Tier 2 records (`Client`, `Temp`, `Order`, `LongTermOrder`, `User`) and any isolated throwaway lookups created for Admin Master tests are registered with `cleanup` for LIFO API-only `DELETE` teardown.
- **Rule 0 (Read-Only DB)**: All seeding, resolution, and cleanup happen exclusively through official REST APIs or UI — never via database writes.
