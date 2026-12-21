import type { APIRequestContext } from '@playwright/test';
import type { TestCleanup } from '../utils/testCleanup';
import { defaultEntities } from '../test-data/defaultEntities';
import { EntitiesApi, type SeededClient, type SeededTemp } from './EntitiesApi';

export interface SeededOrderPrerequisites {
  client: SeededClient;
  temp: SeededTemp;
  certification: string;
  specialty: string;
  shiftId: number;
  shiftName: string;
  perDiemOrderTypeId: number;
  longTermOrderTypeId: number;
}

/**
 * Phase 8.4 — Unified Hybrid API Seeder Facade (`api/ApiSeeder.ts`).
 *
 * Exposed via the `apiSeeder` Playwright fixture in `fixtures/customFixtures.ts`.
 * Enables fast REST entity setup (Clients, Temps, Users, Orders, Long-Term Orders,
 * Admin Lookups) with automatic LIFO API-only teardown via `cleanup`.
 */
export class ApiSeeder extends EntitiesApi {
  constructor(request: APIRequestContext, cleanup?: TestCleanup) {
    super(request, cleanup);
  }

  /**
   * Seeds a fresh Active Client + Active Temp + resolves active Shift, mapped
   * Certification/Specialty, and default Order Types in parallel (~300ms vs ~15s via UI).
   */
  async seedOrderPrerequisites(): Promise<SeededOrderPrerequisites> {
    const [pair, refs, client] = await Promise.all([
      this.getActiveMappedCertAndSpecialty(),
      this.getActiveShiftAndOrderTypes(),
      this.seedClient({ status: defaultEntities.clientStatus })
    ]);

    const temp = await this.seedTemp({
      status: defaultEntities.tempStatus,
      certification: pair.certification,
      specialty: pair.specialty
    });

    return {
      client,
      temp,
      certification: pair.certification,
      specialty: pair.specialty,
      shiftId: refs.shift.id,
      shiftName: refs.shift.name,
      perDiemOrderTypeId: refs.perDiemOrderType.id,
      longTermOrderTypeId: refs.longTermOrderType.id
    };
  }
}
