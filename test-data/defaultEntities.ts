/**
 * Canonical Practical QA Defaults (`test-data/defaultEntities.ts`)
 *
 * Single source of truth for Tier 1 shared reference/master data across
 * `api/AdminLookupApi.ts`, `api/EntitiesApi.ts`, `api/ApiSeeder.ts`,
 * Playwright specs, and `manual-qa-agent`.
 *
 * Practical QA Policy (see `context_docs/test_data_strategy.md`):
 * - Tier 1 (Reference/Master Lookups): REUSE these canonical defaults whenever
 *   testing downstream flows (Temp, Client, Order, Long-Term Order). Never seed
 *   throwaway Certifications, Specialties, Shifts, Order Types, or Status Options
 *   unless the test specifically verifies that master entity's CRUD, Inactive
 *   filtering, custom mapping, or protected-delete behavior.
 * - Tier 2 (Transactional Entities): CREATE FRESH per test (`Temp`, `Client`,
 *   `Order`, `LongTermOrder`, `User`) via `apiSeeder` + LIFO `cleanup` for
 *   parallel-worker isolation, built on top of Tier 1 canonical defaults.
 * - Tier 3 (Protected Baselines): NEVER edit, deactivate, or delete any record
 *   listed in `protectedBaselines`. Tests that mutate/delete lookups MUST create
 *   their own isolated throwaway lookup record first.
 */

export const defaultEntities = {
  certification: 'RN',
  specialty: 'ER',
  status: {
    active: 'Active',
    inactive: 'Inactive',
  },
  tempStatus: 'Active',
  clientStatus: 'Active',
  shift: {
    name: '8D',
    startTime: '07:00',
    endTime: '15:00',
  },
  orderTypes: {
    perDiem: 'Per Diem',
    longTerm: 'Travel',
  },
} as const;

export type ProtectedLookupEntity =
  | 'certification'
  | 'specialty'
  | 'shift'
  | 'orderType'
  | 'statusOption';

/**
 * Protected baseline master records on staging that shared tests depend on.
 * Automated and manual tests must NEVER edit, deactivate, hide, or delete these rows.
 */
export const protectedBaselines: Readonly<Record<ProtectedLookupEntity, readonly string[]>> = {
  certification: [defaultEntities.certification],
  specialty: [defaultEntities.specialty],
  shift: [defaultEntities.shift.name],
  orderType: [defaultEntities.orderTypes.perDiem, defaultEntities.orderTypes.longTerm],
  statusOption: [defaultEntities.status.active, defaultEntities.status.inactive],
} as const;

/**
 * Permanent staging IDs for Tier 3 protected baselines.
 * Runtime guard in `TestCleanup` refuses to delete these IDs even if mistakenly tracked.
 */
export const protectedBaselineIds: Readonly<Record<ProtectedLookupEntity, readonly string[]>> = {
  certification: ['1'], // RN
  specialty: ['1'], // ER
  shift: ['1'], // 8D
  orderType: ['1', '2'], // Per Diem (#1), Travel (#2)
  statusOption: ['1', '2', '3', '4'], // Client Active/Inactive (#1,#2), Temp Active/Inactive (#3,#4)
} as const;

/**
 * Returns true if the given master lookup name is a protected canonical baseline.
 */
export function isProtectedBaseline(entity: ProtectedLookupEntity, name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return protectedBaselines[entity].some((baseline) => baseline.toLowerCase() === normalized);
}

/**
 * Returns true if the given master lookup ID belongs to a protected canonical baseline.
 */
export function isProtectedBaselineId(entity: string, id: number | string): boolean {
  const ids = (protectedBaselineIds as Record<string, readonly string[] | undefined>)[entity];
  if (!ids) return false;
  return ids.includes(String(id).trim());
}
