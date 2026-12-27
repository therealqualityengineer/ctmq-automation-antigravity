import { Page, Route } from '@playwright/test';
import {
  isProtectedBaseline,
  isProtectedBaselineId,
  type ProtectedLookupEntity,
} from '../test-data/defaultEntities';

export type CleanupEntity =
  | 'order'
  | 'longTermOrder'
  | 'temp'
  | 'client'
  | 'user'
  | 'certification'
  | 'specialty'
  | 'shift'
  | 'orderType'
  | 'statusOption';

const ENTITY_ENDPOINTS: Record<CleanupEntity, string> = {
  order: '/api/orders',
  longTermOrder: '/api/long-term-orders',
  temp: '/api/temps',
  client: '/api/clients',
  user: '/api/admin/users',
  certification: '/api/admin/certifications',
  specialty: '/api/admin/specialties',
  shift: '/api/admin/shifts',
  orderType: '/api/admin/order-types',
  statusOption: '/api/admin/status-options',
};

interface TrackedRecord {
  entity: CleanupEntity;
  id: string;
}

interface RegisteredRoute {
  pattern: string;
  handler: (route: Route) => Promise<void>;
}

/**
 * Opt-in, selective per-test cleanup tracker (STRICTLY API-ONLY).
 *
 * Nothing is deleted automatically unless a specific test opts in via:
 * - Explicit ID tracking: `cleanup.trackTemp(id)`, `cleanup.trackCertification(id)`, etc.
 * - Scoped UI-creation tracking: `cleanup.trackCreated('temp', 'certification')`
 *
 * PERMANENT RULE: Cleanup runs EXCLUSIVELY via official backend REST `DELETE /api/.../:id`
 * endpoints. Direct database deletes or mutations are permanently forbidden — the database
 * connection in this framework is strictly read-only. If a `DELETE` endpoint is not yet
 * implemented for an entity (`405 Method Not Allowed`), teardown skips it gracefully.
 *
 * UI-creation tracking uses Playwright request interception (`page.route`) on POST
 * creation calls so the created ID is captured BEFORE the browser processes the response,
 * making tracking 100% immune to immediate `page.reload()` or cross-page navigation.
 *
 * Teardown runs in reverse dependency order (LIFO) with multi-pass retry for
 * cross-linked records created in the same test, while gracefully skipping
 * protected records (400/409) guarded by backend dependency constraints
 * (e.g., entities linked to Orders, Long-Term Orders, or untracked Temps).
 */
export class TestCleanup {
  private readonly page: Page;
  private readonly tracked: TrackedRecord[] = [];
  private readonly preTeardownHooks: Array<() => Promise<void>> = [];
  private readonly registeredEntities = new Set<CleanupEntity>();
  private readonly registeredRoutes: RegisteredRoute[] = [];
  private readonly routeSetupPromises: Promise<void>[] = [];

  constructor(page: Page) {
    this.page = page;
  }

  /**
   * Registers an async hook that runs BEFORE LIFO DELETE teardown (on both passed and failed tests).
   * Use this when a test saves an editable Order or Long-Term Order against a throwaway master lookup
   * (e.g., an alternate Order Type or Certification) so the Order is reassigned back to canonical
   * defaults (`RN`, `ER`, `8D`, `Per Diem`, `Travel`) before `DELETE /api/admin/.../:id` runs.
   */
  registerPreTeardown(hook: () => Promise<void>): void {
    this.preTeardownHooks.push(hook);
  }

  /**
   * Explicitly track a created entity ID for deletion after the current test completes.
   * Refuses to track Tier 3 protected baseline IDs (`RN`, `ER`, `8D`, `Per Diem`, `Travel`, `Active`, `Inactive`).
   */
  track(entity: CleanupEntity, id: number | string | null | undefined): void {
    if (id === null || id === undefined || String(id).trim() === '') {
      return;
    }
    const normalizedId = String(id).trim();
    if (isProtectedBaselineId(entity, normalizedId)) {
      console.warn(
        `[TestCleanup] Refused to track protected Tier 3 baseline ${entity}#${normalizedId} for deletion.`
      );
      return;
    }
    const existingIdx = this.tracked.findIndex(
      (item) => item.entity === entity && item.id === normalizedId
    );
    if (existingIdx !== -1) {
      this.tracked.splice(existingIdx, 1);
    }
    this.tracked.push({ entity, id: normalizedId });
  }

  /**
   * Remove a previously tracked entity ID so it will NOT be deleted during teardown.
   */
  untrack(entity: CleanupEntity, id: number | string): void {
    const normalizedId = String(id).trim();
    const idx = this.tracked.findIndex(
      (item) => item.entity === entity && item.id === normalizedId
    );
    if (idx !== -1) {
      this.tracked.splice(idx, 1);
    }
  }

  trackOrder(id: number | string | null | undefined): void {
    this.track('order', id);
  }

  trackLongTermOrder(id: number | string | null | undefined): void {
    this.track('longTermOrder', id);
  }

  trackTemp(id: number | string | null | undefined): void {
    this.track('temp', id);
  }

  trackClient(id: number | string | null | undefined): void {
    this.track('client', id);
  }

  trackUser(id: number | string | null | undefined): void {
    this.track('user', id);
  }

  trackCertification(id: number | string | null | undefined): void {
    this.track('certification', id);
  }

  trackSpecialty(id: number | string | null | undefined): void {
    this.track('specialty', id);
  }

  trackShift(id: number | string | null | undefined): void {
    this.track('shift', id);
  }

  trackOrderType(id: number | string | null | undefined): void {
    this.track('orderType', id);
  }

  trackStatusOption(id: number | string | null | undefined): void {
    this.track('statusOption', id);
  }

  /**
   * Opt-in tracking for UI-triggered creations of specific entity type(s) within this test.
   * Intercepts only POST creation requests for the explicitly requested entity types and
   * records created IDs before fulfilling the response to the browser.
   */
  trackCreated(...entities: CleanupEntity[]): void {
    for (const entity of entities) {
      if (this.registeredEntities.has(entity)) continue;
      this.registeredEntities.add(entity);

      const endpoint = ENTITY_ENDPOINTS[entity];
      const pattern = `**${endpoint}`;

      const handler = async (route: Route): Promise<void> => {
        if (route.request().method() !== 'POST') {
          await route.fallback();
          return;
        }

        let pathname: string;
        try {
          pathname = new URL(route.request().url()).pathname.replace(/\/+$/, '');
        } catch {
          await route.fallback();
          return;
        }

        if (pathname !== endpoint) {
          await route.fallback();
          return;
        }

        try {
          const response = await route.fetch();
          const bodyBuf = await response.body();

          if (response.status() >= 200 && response.status() < 300) {
            try {
              const parsed = JSON.parse(bodyBuf.toString('utf-8'));
              const id = parsed?.id ?? parsed?.data?.id;
              const name = parsed?.name ?? parsed?.data?.name;
              const protectedEntities: readonly string[] = [
                'certification',
                'specialty',
                'shift',
                'orderType',
                'statusOption',
              ];
              const isProtectedByName =
                typeof name === 'string' &&
                protectedEntities.includes(entity) &&
                isProtectedBaseline(entity as ProtectedLookupEntity, name);
              if (id !== null && id !== undefined && !isProtectedByName) {
                this.track(entity, id);
              }
            } catch {
              // Non-JSON body; ignore
            }
          }

          await route.fulfill({ response, body: bodyBuf });
        } catch {
          // Page/context closed mid-request; abort/ignore cleanly
          await route.abort().catch(() => {});
        }
      };

      this.registeredRoutes.push({ pattern, handler });
      this.routeSetupPromises.push(
        this.page.route(pattern, handler).then(
          () => {},
          () => {}
        )
      );
    }
  }

  /**
   * Executes LIFO reverse-order API DELETE cleanup for all tracked records in this test.
   * Safe to run on both passed and failed tests.
   */
  async teardown(): Promise<void> {
    if (this.routeSetupPromises.length > 0) {
      await Promise.allSettled(this.routeSetupPromises);
      this.routeSetupPromises.length = 0;
    }

    for (const { pattern, handler } of this.registeredRoutes) {
      await this.page.unroute(pattern, handler).catch(() => {});
    }
    this.registeredRoutes.length = 0;
    this.registeredEntities.clear();

    // Run pre-teardown hooks first (e.g., reassign Orders/Long-Term Orders off throwaway lookups)
    if (this.preTeardownHooks.length > 0) {
      const hooks = [...this.preTeardownHooks].reverse();
      this.preTeardownHooks.length = 0;
      for (const hook of hooks) {
        try {
          await hook();
        } catch (err) {
          console.warn(`[TestCleanup] Pre-teardown hook failed: ${(err as Error).message}`);
        }
      }
    }

    if (this.tracked.length === 0) {
      return;
    }

    // Reverse to LIFO order (delete newest/child entities before parent entities)
    let remaining = [...this.tracked].reverse();
    this.tracked.length = 0;

    const maxPasses = 3;
    for (let pass = 0; pass < maxPasses && remaining.length > 0; pass++) {
      const deferred: TrackedRecord[] = [];
      let deletedInPass = 0;

      for (const record of remaining) {
        if (isProtectedBaselineId(record.entity, record.id)) {
          console.warn(
            `[TestCleanup] Blocked deletion of protected Tier 3 baseline ${record.entity}#${record.id}.`
          );
          continue;
        }
        const endpoint = `${ENTITY_ENDPOINTS[record.entity]}/${record.id}`;
        try {
          const response = await this.page.request.delete(endpoint, { timeout: 15000 });
          const status = response.status();

          if (status >= 200 && status < 300) {
            deletedInPass++;
          } else if (status === 405) {
            // DELETE API endpoint not yet available for this entity; DB is strictly read-only so skip gracefully
            console.warn(
              `[TestCleanup] Skipped ${record.entity}#${record.id} — DELETE ${endpoint} returned 405 (API method not yet available; direct DB deletes are strictly forbidden)`
            );
          } else if (status === 404) {
            // Already deleted by the test itself (or endpoint not yet registered)
            deletedInPass++;
          } else if (status === 400 || status === 409) {
            // Possibly blocked by another record in this same test that hasn't been deleted yet
            deferred.push(record);
          } else {
            console.warn(`[TestCleanup] Unexpected status ${status} deleting ${endpoint}`);
          }
        } catch (err) {
          console.warn(`[TestCleanup] Failed deleting ${endpoint}: ${(err as Error).message}`);
        }
      }

      remaining = deferred;
      if (deletedInPass === 0) {
        break;
      }
    }

    if (remaining.length > 0) {
      const summary = remaining.map((r) => `${r.entity}#${r.id}`).join(', ');
      console.warn(`[TestCleanup] Skipped protected/linked record(s): ${summary}`);
    }
  }
}
