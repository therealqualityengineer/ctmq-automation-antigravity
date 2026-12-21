import { BaseApiClient } from './BaseApiClient';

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

/**
 * Phase 8.4 — Admin Lookup API Seeder (`api/AdminLookupApi.ts`).
 * Fast REST API setup/lookup for Certifications, Specialties, Shifts, Order Types, and Status Options.
 */
export class AdminLookupApi extends BaseApiClient {
  async listCertifications(): Promise<SeededCertification[]> {
    const res = await this.get('/api/admin/certifications');
    return this.extractItems<SeededCertification>(res.data);
  }

  async listSpecialties(): Promise<SeededSpecialty[]> {
    const res = await this.get('/api/admin/specialties');
    return this.extractItems<SeededSpecialty>(res.data);
  }

  async listShifts(): Promise<SeededShift[]> {
    const res = await this.get('/api/admin/shifts?page=1&pageSize=100');
    return this.extractItems<SeededShift>(res.data);
  }

  async listOrderTypes(category?: 'PerDiem' | 'LongTerm'): Promise<SeededOrderType[]> {
    const query = category ? `?category=${category}&page=1&pageSize=100` : '?page=1&pageSize=100';
    const res = await this.get(`/api/admin/order-types${query}`);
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
      const certs = await this.listCertifications();
      const activeCert = certs.find((c) => c.status === 'Active') || (await this.seedCertification());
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
   * Resolves an existing Active Certification + mapped Active Specialty pair (or seeds one if missing).
   */
  async getActiveMappedCertAndSpecialty(): Promise<{ certification: string; specialty: string }> {
    const [certs, specs] = await Promise.all([this.listCertifications(), this.listSpecialties()]);
    const activeCertNames = new Set(
      certs.filter((c) => String(c.status).toLowerCase() === 'active').map((c) => c.name)
    );
    const matched = specs.find(
      (s) =>
        String(s.status).toLowerCase() === 'active' &&
        s.certificationMapping &&
        activeCertNames.has(s.certificationMapping)
    );
    if (matched) {
      return { certification: matched.certificationMapping, specialty: matched.name };
    }
    const cert = await this.seedCertification();
    const spec = await this.seedSpecialty({ certificationMapping: cert.name });
    return { certification: cert.name, specialty: spec.name };
  }

  /**
   * Resolves an active shift + default order types for PerDiem and LongTerm orders.
   */
  async getActiveShiftAndOrderTypes(): Promise<{
    shift: SeededShift;
    perDiemOrderType: SeededOrderType;
    longTermOrderType: SeededOrderType;
  }> {
    const [shifts, perDiemTypes, longTermTypes] = await Promise.all([
      this.listShifts(),
      this.listOrderTypes('PerDiem'),
      this.listOrderTypes('LongTerm'),
    ]);
    const shift =
      shifts.find((s) => Boolean((s as unknown as { isDefault?: boolean }).isDefault)) ||
      shifts.find((s) => !s.status || String(s.status).toLowerCase() === 'active') ||
      shifts[0] ||
      (await this.seedShift());
    const perDiemOrderType =
      perDiemTypes.find((o) => o.category === 'PerDiem' && o.status === 'Active' && o.isDefault) ||
      perDiemTypes.find((o) => o.category === 'PerDiem' && o.status === 'Active') ||
      (await this.seedOrderType({ category: 'PerDiem', status: 'Active' }));
    const longTermOrderType =
      longTermTypes.find((o) => o.category === 'LongTerm' && o.status === 'Active' && o.isDefault) ||
      longTermTypes.find((o) => o.category === 'LongTerm' && o.status === 'Active') ||
      (await this.seedOrderType({ category: 'LongTerm', status: 'Active' }));

    return { shift, perDiemOrderType, longTermOrderType };
  }
}
