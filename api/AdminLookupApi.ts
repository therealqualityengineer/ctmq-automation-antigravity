import { BaseApiClient } from './BaseApiClient';
import { defaultEntities } from '../test-data/defaultEntities';

export interface SeededCertification {
  id: number;
  name: string;
  status: string;
}

export interface SeededSpecialty {
  id: number;
  name: string;
  certificationMapping: string;
  status: string;
}

export interface SeededShift {
  id: number;
  name: string;
  startTime: string;
  endTime: string;
  status: string;
  isDefault?: boolean;
}

export interface SeededOrderType {
  id: number;
  category: 'PerDiem' | 'LongTerm' | string;
  name: string;
  status: string;
  isDefault: boolean;
}

export interface SeededStatusOption {
  id: number;
  category: string;
  name: string;
  status: string;
}

let cachedCertSpecPair: { certification: string; specialty: string } | null = null;
let cachedShiftAndOrderTypes: {
  shift: SeededShift;
  perDiemOrderType: SeededOrderType;
  longTermOrderType: SeededOrderType;
} | null = null;

function byIdAsc<T extends { id?: number | string }>(a: T, b: T): number {
  return Number(a.id ?? Number.MAX_SAFE_INTEGER) - Number(b.id ?? Number.MAX_SAFE_INTEGER);
}

function parseCertificationMappings(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Phase 8.4 — Admin Lookup API Seeder (`api/AdminLookupApi.ts`).
 * Fast REST API setup/lookup for Certifications, Specialties, Shifts, Order Types, and Status Options.
 */
export class AdminLookupApi extends BaseApiClient {
  async listCertifications(search?: string): Promise<SeededCertification[]> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (search) params.set('search', search);
    const res = await this.get(`/api/admin/certifications?${params.toString()}`);
    return this.extractItems<SeededCertification>(res.data);
  }

  async listSpecialties(search?: string): Promise<SeededSpecialty[]> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (search) params.set('search', search);
    const res = await this.get(`/api/admin/specialties?${params.toString()}`);
    return this.extractItems<SeededSpecialty>(res.data);
  }

  async listShifts(search?: string): Promise<SeededShift[]> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (search) params.set('search', search);
    const res = await this.get(`/api/admin/shifts?${params.toString()}`);
    return this.extractItems<SeededShift>(res.data);
  }

  async listOrderTypes(category?: 'PerDiem' | 'LongTerm', search?: string): Promise<SeededOrderType[]> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (category) params.set('category', category);
    if (search) params.set('search', search);
    const res = await this.get(`/api/admin/order-types?${params.toString()}`);
    return this.extractItems<SeededOrderType>(res.data);
  }

  async seedCertification(
    overrides: Partial<{ name: string; status: 'Active' | 'Inactive' }> = {}
  ): Promise<SeededCertification> {
    const payload = {
      name: overrides.name || this.uniqueTag('ApiCert'),
      status: overrides.status || 'Active'
    };
    const res = await this.post<SeededCertification>('/api/admin/certifications', payload);
    if (!res.ok) {
      throw new Error(`seedCertification failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    this.track('certification', this.extractId(res.data));
    return res.data;
  }

  async seedSpecialty(
    overrides: Partial<{ name: string; certificationMapping: string; status: 'Active' | 'Inactive' }> = {}
  ): Promise<SeededSpecialty> {
    let certMapping = overrides.certificationMapping;
    if (!certMapping) {
      const certs = [...(await this.listCertifications())].sort(byIdAsc);
      const canonicalCertLower = defaultEntities.certification.toLowerCase();
      const activeCert =
        certs.find((c) => c.status === 'Active' && c.name?.trim().toLowerCase() === canonicalCertLower) ||
        certs.find((c) => c.status === 'Active') ||
        (await this.seedCertification());
      certMapping = activeCert.name;
    }
    const payload = {
      name: overrides.name || this.uniqueTag('ApiSpec'),
      certificationMapping: certMapping,
      status: overrides.status || 'Active'
    };
    const res = await this.post<SeededSpecialty>('/api/admin/specialties', payload);
    if (!res.ok) {
      throw new Error(`seedSpecialty failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    this.track('specialty', this.extractId(res.data));
    return res.data;
  }

  async seedShift(
    overrides: Partial<{ name: string; startTime: string; endTime: string; status: 'Active' | 'Inactive' }> = {}
  ): Promise<SeededShift> {
    const payload = {
      name: overrides.name || this.uniqueTag('ApiShift'),
      startTime: overrides.startTime || '07:00',
      endTime: overrides.endTime || '15:00',
      status: overrides.status || 'Active'
    };
    const res = await this.post<SeededShift>('/api/admin/shifts', payload);
    if (!res.ok) {
      throw new Error(`seedShift failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    this.track('shift', this.extractId(res.data));
    return res.data;
  }

  async seedOrderType(
    overrides: Partial<{
      category: 'PerDiem' | 'LongTerm';
      name: string;
      status: 'Active' | 'Hidden';
      isDefault: boolean;
    }> = {}
  ): Promise<SeededOrderType> {
    const payload = {
      category: overrides.category || 'PerDiem',
      name: overrides.name || this.uniqueTag('ApiOT'),
      status: overrides.status || 'Active',
      isDefault: overrides.isDefault ?? false
    };
    const res = await this.post<SeededOrderType>('/api/admin/order-types', payload);
    if (!res.ok) {
      throw new Error(`seedOrderType failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    this.track('orderType', this.extractId(res.data));
    return res.data;
  }

  async seedStatusOption(
    overrides: Partial<{ category: string; name: string; status: 'Active' | 'Inactive' }> = {}
  ): Promise<SeededStatusOption> {
    const payload = {
      category: overrides.category || 'Temp',
      name: overrides.name || this.uniqueTag('ApiStatus'),
      status: overrides.status || 'Active'
    };
    const res = await this.post<SeededStatusOption>('/api/admin/status-options', payload);
    if (!res.ok) {
      throw new Error(`seedStatusOption failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    this.track('statusOption', this.extractId(res.data));
    return res.data;
  }

  /**
   * Resolves the canonical Active Certification + mapped Active Specialty pair
   * (`defaultEntities.certification` = `RN`, `defaultEntities.specialty` = `ER`)
   * before falling back to the lowest-ID active mapped pair (or seeding if empty).
   * Cached per Playwright worker when resolved from existing records.
   */
  async getActiveMappedCertAndSpecialty(
    forceRefresh: boolean = false
  ): Promise<{ certification: string; specialty: string }> {
    if (!forceRefresh && cachedCertSpecPair) {
      return cachedCertSpecPair;
    }

    const canonicalCertLower = defaultEntities.certification.toLowerCase();
    const canonicalSpecLower = defaultEntities.specialty.toLowerCase();

    // Fast targeted search for canonical pair first (immune to >100-row pagination)
    const [targetedCerts, targetedSpecs] = await Promise.all([
      this.listCertifications(defaultEntities.certification),
      this.listSpecialties(defaultEntities.specialty)
    ]);

    const exactCanonicalCert = [...targetedCerts]
      .sort(byIdAsc)
      .find(
        (c) =>
          String(c.status).toLowerCase() === 'active' &&
          c.name?.trim().toLowerCase() === canonicalCertLower
      );
    if (exactCanonicalCert) {
      const exactCanonicalSpec = [...targetedSpecs]
        .sort(byIdAsc)
        .find(
          (s) =>
            String(s.status).toLowerCase() === 'active' &&
            s.name?.trim().toLowerCase() === canonicalSpecLower &&
            parseCertificationMappings(s.certificationMapping).some(
              (m) => m.toLowerCase() === canonicalCertLower
            )
        );
      if (exactCanonicalSpec) {
        cachedCertSpecPair = {
          certification: exactCanonicalCert.name.trim(),
          specialty: exactCanonicalSpec.name.trim()
        };
        return cachedCertSpecPair;
      }
    }

    const [certs, specs] = await Promise.all([this.listCertifications(), this.listSpecialties()]);
    const activeCertByLower = new Map<string, string>();
    for (const c of [...certs].sort(byIdAsc)) {
      if (String(c.status).toLowerCase() === 'active' && c.name) {
        activeCertByLower.set(c.name.trim().toLowerCase(), c.name.trim());
      }
    }

    const activeSpecs = [...specs]
      .filter((s) => String(s.status).toLowerCase() === 'active' && s.name && s.certificationMapping)
      .sort(byIdAsc);

    // Priority 1: Exact canonical Certification (RN) + canonical Specialty (ER)
    const canonicalCertName = activeCertByLower.get(canonicalCertLower);
    if (canonicalCertName) {
      const exactCanonical = activeSpecs.find(
        (s) =>
          s.name.trim().toLowerCase() === canonicalSpecLower &&
          parseCertificationMappings(s.certificationMapping).some((m) => m.toLowerCase() === canonicalCertLower)
      );
      if (exactCanonical) {
        cachedCertSpecPair = { certification: canonicalCertName, specialty: exactCanonical.name.trim() };
        return cachedCertSpecPair;
      }

      // Priority 2: Canonical Certification (RN) + any active specialty mapped to it
      const anyForCanonicalCert = activeSpecs.find((s) =>
        parseCertificationMappings(s.certificationMapping).some((m) => m.toLowerCase() === canonicalCertLower)
      );
      if (anyForCanonicalCert) {
        cachedCertSpecPair = { certification: canonicalCertName, specialty: anyForCanonicalCert.name.trim() };
        return cachedCertSpecPair;
      }
    }

    // Priority 3: Lowest-ID existing active mapped Certification/Specialty pair
    for (const spec of activeSpecs) {
      const mappedActiveCert = parseCertificationMappings(spec.certificationMapping)
        .map((m) => activeCertByLower.get(m.toLowerCase()))
        .find((found): found is string => Boolean(found));
      if (mappedActiveCert) {
        cachedCertSpecPair = { certification: mappedActiveCert, specialty: spec.name.trim() };
        return cachedCertSpecPair;
      }
    }

    // Priority 4: Empty environment fallback (seeded & tracked for cleanup — intentionally not cached)
    const cert = await this.seedCertification();
    const spec = await this.seedSpecialty({ certificationMapping: cert.name });
    return { certification: cert.name, specialty: spec.name };
  }

  /**
   * Resolves the canonical active Shift (`8D` / `isDefault`) and default active
   * Order Types (`Per Diem` for PerDiem, `Travel` for LongTerm).
   * Cached per Playwright worker when all 3 are resolved from existing records.
   */
  async getActiveShiftAndOrderTypes(forceRefresh: boolean = false): Promise<{
    shift: SeededShift;
    perDiemOrderType: SeededOrderType;
    longTermOrderType: SeededOrderType;
  }> {
    if (!forceRefresh && cachedShiftAndOrderTypes) {
      return cachedShiftAndOrderTypes;
    }

    const [shiftsRaw, perDiemRaw, longTermRaw] = await Promise.all([
      this.listShifts(),
      this.listOrderTypes('PerDiem'),
      this.listOrderTypes('LongTerm'),
    ]);

    const shifts = [...shiftsRaw].sort(byIdAsc);
    const perDiemTypes = [...perDiemRaw].sort(byIdAsc);
    const longTermTypes = [...longTermRaw].sort(byIdAsc);

    const isShiftActive = (s: SeededShift): boolean =>
      !s.status || String(s.status).toLowerCase() === 'active';
    const canonicalShiftLower = defaultEntities.shift.name.toLowerCase();
    const canonicalPerDiemLower = defaultEntities.orderTypes.perDiem.toLowerCase();
    const canonicalLongTermLower = defaultEntities.orderTypes.longTerm.toLowerCase();

    const existingShift =
      shifts.find((s) => isShiftActive(s) && s.name?.trim().toLowerCase() === canonicalShiftLower) ||
      shifts.find((s) => isShiftActive(s) && Boolean(s.isDefault)) ||
      shifts.find((s) => isShiftActive(s)) ||
      shifts[0];

    const existingPerDiem =
      perDiemTypes.find(
        (o) =>
          o.category === 'PerDiem' &&
          o.status === 'Active' &&
          o.name?.trim().toLowerCase() === canonicalPerDiemLower
      ) ||
      perDiemTypes.find((o) => o.category === 'PerDiem' && o.status === 'Active' && o.isDefault) ||
      perDiemTypes.find((o) => o.category === 'PerDiem' && o.status === 'Active');

    const existingLongTerm =
      longTermTypes.find(
        (o) =>
          o.category === 'LongTerm' &&
          o.status === 'Active' &&
          o.name?.trim().toLowerCase() === canonicalLongTermLower
      ) ||
      longTermTypes.find((o) => o.category === 'LongTerm' && o.status === 'Active' && o.isDefault) ||
      longTermTypes.find((o) => o.category === 'LongTerm' && o.status === 'Active');

    const shift = existingShift || (await this.seedShift());
    const perDiemOrderType =
      existingPerDiem || (await this.seedOrderType({ category: 'PerDiem', status: 'Active' }));
    const longTermOrderType =
      existingLongTerm || (await this.seedOrderType({ category: 'LongTerm', status: 'Active' }));

    const resolved = { shift, perDiemOrderType, longTermOrderType };
    if (existingShift && existingPerDiem && existingLongTerm) {
      cachedShiftAndOrderTypes = resolved;
    }
    return resolved;
  }
}
