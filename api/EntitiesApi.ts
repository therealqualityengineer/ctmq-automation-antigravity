import { addTempData, type TempPayload } from '../test-data/addTempData';
import type { ClientPayload } from '../test-data/clientData';
import { defaultEntities } from '../test-data/defaultEntities';
import type { UserDetailPayload } from '../test-data/userDetailData';
import { AdminLookupApi } from './AdminLookupApi';

export interface SeededClient extends ClientPayload {
  id: number;
}

export interface SeededTemp extends TempPayload {
  id: number;
}

export interface SeededUser extends Partial<UserDetailPayload> {
  id: number;
  username: string;
  email: string;
}

export interface OrderSeedInput {
  clientId?: number;
  tempId?: number | null;
  jobDate?: string;
  shiftOptionId?: number;
  startTime?: string;
  endTime?: string;
  certification?: string;
  specialty?: string;
  orderTypeId?: number;
  notes?: string;
}

export interface LongTermOrderSeedInput extends Omit<OrderSeedInput, 'jobDate'> {
  startDate?: string;
  endDate?: string;
}

export interface SeededOrder {
  id: number;
  clientId: number;
  tempId?: number | null;
  [key: string]: any;
}

function normalizeTo24hTime(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^\d{2}:\d{2}/.test(trimmed)) return trimmed.slice(0, 5);
  const ampm = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!ampm) return fallback;
  let hh = Number(ampm[1]);
  const mm = ampm[2];
  const meridiem = ampm[3].toUpperCase();
  if (meridiem === 'PM' && hh < 12) hh += 12;
  if (meridiem === 'AM' && hh === 12) hh = 0;
  return `${String(hh).padStart(2, '0')}:${mm}`;
}

/**
 * Phase 8.4 — Core Entity REST API Seeders (`api/EntitiesApi.ts`).
 *
 * Fast, deterministic REST setup for Clients, Temps, Users, Orders, and Long-Term Orders.
 * Every seeded record is automatically tracked with `TestCleanup` (`cleanup`) for
 * reverse-dependency (LIFO) API-only teardown.
 */
export class EntitiesApi extends AdminLookupApi {
  async listActiveClients(): Promise<SeededClient[]> {
    const res = await this.get('/api/clients?status=Active&pageSize=200');
    return this.extractItems<SeededClient>(res.data);
  }

  async listActiveTemps(): Promise<SeededTemp[]> {
    const res = await this.get('/api/temps?status=Active&pageSize=200');
    return this.extractItems<SeededTemp>(res.data);
  }

  async seedClient(overrides: Partial<ClientPayload> = {}): Promise<SeededClient> {
    const tag = this.uniqueTag('ApiClient');
    const payload: ClientPayload = {
      fullName: `${tag} Medical Center`,
      email: `${tag.toLowerCase()}@example.com`,
      address: '100 Automation Way',
      city: 'Beverly Hills',
      state: 'CA',
      zip: '90210',
      county: 'Los Angeles County',
      status: defaultEntities.clientStatus,
      ...overrides
    };

    const res = await this.post<SeededClient>('/api/clients', payload);
    if (!res.ok) {
      throw new Error(`seedClient failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    const id = this.extractId(res.data);
    this.track('client', id);
    return { ...payload, ...(res.data || {}), id: Number(id) };
  }

  async seedTemp(overrides: Partial<TempPayload> = {}): Promise<SeededTemp> {
    const tag = this.uniqueTag('ApiTemp');
    const base = addTempData.generateTemp(tag);
    let certification = overrides.certification || base.certification;
    let specialty = overrides.specialty || base.specialty;

    if (!certification || !specialty) {
      const activePair = await this.getActiveMappedCertAndSpecialty();
      certification = certification || activePair.certification;
      specialty = specialty || activePair.specialty;
    }

    const payload: TempPayload = {
      ...base,
      status: defaultEntities.tempStatus,
      certification,
      specialty,
      ...overrides
    };

    const res = await this.post<SeededTemp>('/api/temps', payload);
    if (!res.ok) {
      throw new Error(`seedTemp failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    const id = this.extractId(res.data);
    this.track('temp', id);
    return { ...payload, ...(res.data || {}), id: Number(id) };
  }

  async seedUser(overrides: Partial<UserDetailPayload> = {}): Promise<SeededUser> {
    const tag = this.uniqueTag('apiuser').toLowerCase();
    const ephemeralPass = overrides.password || `Tmp#${Date.now().toString(36)}Aa1!`;
    const payload: UserDetailPayload = {
      fullName: overrides.fullName || `API Seeded ${tag}`,
      username: overrides.username || tag,
      title: overrides.title || 'Staffing Coordinator',
      email: overrides.email || `${tag}@example.com`,
      password: ephemeralPass,
      confirmPassword: overrides.confirmPassword || ephemeralPass,
      isActive: overrides.isActive ?? true,
      role: overrides.role || 'Staffing Admin'
    };

    const res = await this.post<SeededUser>('/api/admin/users', payload);
    if (!res.ok) {
      throw new Error(`seedUser failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    const id = this.extractId(res.data);
    this.track('user', id);
    return { ...payload, ...(res.data || {}), id: Number(id) };
  }

  async seedOrder(overrides: OrderSeedInput = {}): Promise<SeededOrder> {
    const [client, pair, refs] = await Promise.all([
      overrides.clientId ? Promise.resolve({ id: overrides.clientId }) : this.seedClient({ status: defaultEntities.clientStatus }),
      overrides.certification && overrides.specialty
        ? Promise.resolve({ certification: overrides.certification, specialty: overrides.specialty })
        : this.getActiveMappedCertAndSpecialty(),
      this.getActiveShiftAndOrderTypes()
    ]);

    const futureDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const payload: Record<string, unknown> = {
      clientId: client.id,
      jobDate: overrides.jobDate || futureDate,
      shiftOptionId: overrides.shiftOptionId ?? refs.shift.id,
      startTime: overrides.startTime || normalizeTo24hTime(refs.shift.startTime, '07:00'),
      endTime: overrides.endTime || normalizeTo24hTime(refs.shift.endTime, '15:00'),
      certification: pair.certification,
      specialty: pair.specialty,
      orderTypeId: overrides.orderTypeId ?? refs.perDiemOrderType.id
    };
    if (overrides.tempId !== undefined && overrides.tempId !== null) {
      payload.tempId = overrides.tempId;
    }
    if (overrides.notes) {
      payload.notes = overrides.notes;
    }

    const res = await this.post<SeededOrder>('/api/orders', payload);
    if (!res.ok) {
      throw new Error(`seedOrder failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    const id = this.extractId(res.data);
    this.track('order', id);
    return { ...(res.data || {}), id: Number(id), clientId: Number(client.id) };
  }

  async seedLongTermOrder(overrides: LongTermOrderSeedInput = {}): Promise<SeededOrder> {
    const [client, pair, refs] = await Promise.all([
      overrides.clientId ? Promise.resolve({ id: overrides.clientId }) : this.seedClient({ status: defaultEntities.clientStatus }),
      overrides.certification && overrides.specialty
        ? Promise.resolve({ certification: overrides.certification, specialty: overrides.specialty })
        : this.getActiveMappedCertAndSpecialty(),
      this.getActiveShiftAndOrderTypes()
    ]);

    const startDate = overrides.startDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const endDate = overrides.endDate || new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);

    const payload: Record<string, unknown> = {
      clientId: client.id,
      startDate,
      endDate,
      shiftOptionId: overrides.shiftOptionId ?? refs.shift.id,
      startTime: overrides.startTime || normalizeTo24hTime(refs.shift.startTime, '07:00'),
      endTime: overrides.endTime || normalizeTo24hTime(refs.shift.endTime, '15:00'),
      certification: pair.certification,
      specialty: pair.specialty,
      orderTypeId: overrides.orderTypeId ?? refs.longTermOrderType.id
    };
    if (overrides.tempId !== undefined && overrides.tempId !== null) {
      payload.tempId = overrides.tempId;
    }
    if (overrides.notes) {
      payload.notes = overrides.notes;
    }

    const res = await this.post<SeededOrder>('/api/long-term-orders', payload);
    if (!res.ok) {
      throw new Error(`seedLongTermOrder failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    const id = this.extractId(res.data);
    this.track('longTermOrder', id);
    return { ...(res.data || {}), id: Number(id), clientId: Number(client.id) };
  }
}
