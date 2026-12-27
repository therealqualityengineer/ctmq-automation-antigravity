#!/usr/bin/env node
/**
 * Safe Staging Master Lookup Cleanup Utility (Option A: Unlink-Then-Delete)
 *
 * STRICTLY API-ONLY (Rule 0):
 * Uses ONLY official backend REST endpoints (/api/auth/login, GET, PUT, DELETE).
 * Never connects to or modifies PostgreSQL directly.
 *
 * Defaults to --dry-run (read-only audit). Nothing is modified until --execute is passed.
 *
 * Usage:
 *   npm run staging:cleanup -- --dry-run
 *   npm run staging:cleanup -- --entities=certifications,shifts --dry-run
 *   npm run staging:cleanup -- --entities=certifications,shifts --mode=pattern --execute
 *   npm run staging:cleanup -- --entities=certifications,shifts --mode=allowlist --keep=RN,LPN,CNA,8D,12D --execute
 *   npm run staging:cleanup -- --entities=certifications,shifts --execute --deactivate-blocked
 */

const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.resolve(__dirname, '../.env') });

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

// Tier 3 Canonical Protected Baselines (mirrors test-data/defaultEntities.ts)
const CANONICAL_DEFAULTS = {
  certification: 'RN',
  specialty: 'ER',
  shift: '8D',
  perDiemOrderType: 'Per Diem',
  longTermOrderType: 'Travel',
  tempStatus: 'Active',
  clientStatus: 'Active',
};

const PROTECTED_BASELINES = {
  certifications: ['RN'],
  specialties: ['ER'],
  shifts: ['8D'],
  'order-types': ['Per Diem', 'Travel'],
  'status-options': ['Active', 'Inactive'],
};

// Heuristics identifying automation / manual-QA test records in --mode=pattern
const TEST_DATA_PATTERNS = [
  /^auto/i,
  /^api[_-]?/i,
  /^manualqa/i,
  /^test/i,
  /^qa[_-]/i,
  /^ordqa/i,
  /^ltqa/i,
  /^lkp[_-]/i,
  /^dyn[_-]/i,
  /^done[_-]/i,
  /^rapid[_-]/i,
  /^del[_-]/i,
  /^dup[_-]/i,
  /^edit[_-]/i,
  /^unmapped/i,
  /^mapped/i,
  /^inact/i,
  /^hidden/i,
  /^tempcert/i,
  /^tempspec/i,
  /^cert[_-]?test/i,
  /^shift[_-]?test/i,
  /^spec[_-]?test/i,
  /^ctmq[_-]?\d+/i,
  /\d{6,}/, // Unix timestamps / uniqueTag numeric suffixes (6+ consecutive digits)
  /_\d{4,}$/, // Trailing underscore + 4+ digits
  /^.{45,}$/, // Max-length / boundary test strings
];

function parseArgs(argv) {
  const args = {
    execute: false,
    mode: 'pattern', // 'pattern' | 'allowlist'
    entities: ['certifications', 'shifts'],
    keep: [],
    deactivateBlocked: false,
    deleteTestTemps: false,
    verbose: false,
  };

  for (const raw of argv) {
    if (raw === '--execute') args.execute = true;
    else if (raw === '--dry-run') args.execute = false;
    else if (raw === '--deactivate-blocked') args.deactivateBlocked = true;
    else if (raw === '--delete-test-temps') args.deleteTestTemps = true;
    else if (raw === '--verbose') args.verbose = true;
    else if (raw.startsWith('--mode=')) {
      const val = raw.slice('--mode='.length).trim().toLowerCase();
      if (val !== 'pattern' && val !== 'allowlist') {
        throw new Error(`Invalid --mode="${val}". Expected "pattern" or "allowlist".`);
      }
      args.mode = val;
    } else if (raw.startsWith('--entities=')) {
      const val = raw.slice('--entities='.length).trim().toLowerCase();
      if (val === 'all') {
        args.entities = ['certifications', 'specialties', 'shifts', 'order-types', 'status-options'];
      } else {
        args.entities = val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    } else if (raw.startsWith('--keep=')) {
      args.keep = raw
        .slice('--keep='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (raw === '--help' || raw === '-h') {
      printUsage();
      process.exit(0);
    }
  }

  const validEntities = new Set(['certifications', 'specialties', 'shifts', 'order-types', 'status-options']);
  for (const e of args.entities) {
    if (!validEntities.has(e)) {
      throw new Error(`Unknown entity "${e}". Valid: ${[...validEntities].join(', ')}, all`);
    }
  }

  return args;
}

function printUsage() {
  console.log(`
Safe Staging Master Lookup Cleanup Utility (API-Only, Dry-Run Default)

Options:
  --dry-run                Preview records, links, and planned actions without mutating (default)
  --execute                Execute unlink + delete actions against staging
  --entities=<list|all>    Comma-separated: certifications,specialties,shifts,order-types,status-options
                           (default: certifications,shifts)
  --mode=<pattern|allowlist>
                           pattern   (default): only target records matching test-data naming patterns
                           allowlist: target ALL records not in Tier 3 protected baselines or --keep
  --keep=<names>           Comma-separated additional record names to protect (case-insensitive)
  --deactivate-blocked     When --execute is set, mark Voided-Order-blocked Active lookups Inactive
  --verbose                Print detailed per-record link diagnostics
`);
}

function getStagingOrigin() {
  const raw = (process.env.BASE_URL || process.env.URL || '').trim();
  if (!raw) throw new Error('Missing URL or BASE_URL in .env');
  const parsed = new URL(raw);
  if (LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Localhost target ("${raw}") is blocked. Point URL in .env to Render staging.`);
  }
  return parsed.origin;
}

function looksLikeTestRecord(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return false;
  return TEST_DATA_PATTERNS.some((re) => re.test(trimmed));
}

function norm(val) {
  return String(val || '').trim().toLowerCase();
}

function normalizeTime24h(raw, fallback) {
  if (!raw) return fallback;
  const trimmed = String(raw).trim();
  if (/^\d{2}:\d{2}/.test(trimmed)) return trimmed.slice(0, 5);
  const m = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return fallback;
  let hh = Number(m[1]);
  const mm = m[2];
  const mer = m[3].toUpperCase();
  if (mer === 'PM' && hh < 12) hh += 12;
  if (mer === 'AM' && hh === 12) hh = 0;
  return `${String(hh).padStart(2, '0')}:${mm}`;
}

function normalizeDateIso(raw) {
  if (!raw) return null;
  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return isoMatch ? isoMatch[1] : str;
}

class StagingApiClient {
  constructor(origin) {
    this.origin = origin;
    this.cookies = new Map();
  }

  _updateCookies(res) {
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const header of setCookies) {
      const firstPair = String(header).split(';')[0];
      const eqIdx = firstPair.indexOf('=');
      if (eqIdx > 0) {
        this.cookies.set(firstPair.slice(0, eqIdx).trim(), firstPair.slice(eqIdx + 1).trim());
      }
    }
  }

  _cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async request(method, endpoint, body) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const headers = { Accept: 'application/json' };
      const cookie = this._cookieHeader();
      if (cookie) headers.Cookie = cookie;
      if (body !== undefined) headers['Content-Type'] = 'application/json';

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const res = await fetch(`${this.origin}${endpoint}`, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });
        this._updateCookies(res);
        let data = null;
        const text = await res.text();
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = { rawText: text };
        }
        if ((res.status === 429 || res.status >= 502) && attempt < 3) {
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          continue;
        }
        return { status: res.status, ok: res.ok, data };
      } finally {
        clearTimeout(timer);
      }
    }
  }

  async login() {
    const username = process.env.Staffing_USERNAME || 'qaengineer';
    const password = process.env.Staffing_PASSWORD || '';
    if (!password) {
      throw new Error('Missing Staffing_PASSWORD in .env');
    }

    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await this.request('POST', '/api/auth/login', { username, password });
      if (res.status === 200) {
        const me = await this.request('GET', '/api/auth/me');
        if (me.status === 200) return me.data;
      }
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw new Error(`Login failed (HTTP ${res.status}): ${JSON.stringify(res.data)}`);
    }
    throw new Error('Login failed after retries');
  }

  async fetchAllPages(baseEndpoint, extraParams = {}) {
    const items = [];
    const seenIds = new Set();
    let page = 1;
    const pageSize = 100;

    while (page <= 100) {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        ...extraParams,
      });
      const sep = baseEndpoint.includes('?') ? '&' : '?';
      const res = await this.request('GET', `${baseEndpoint}${sep}${params.toString()}`);
      if (!res.ok) {
        throw new Error(`GET ${baseEndpoint} page ${page} failed (${res.status}): ${JSON.stringify(res.data)}`);
      }
      const batch = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.items)
          ? res.data.items
          : Array.isArray(res.data?.data)
            ? res.data.data
            : [];

      if (batch.length === 0) break;

      let addedThisPage = 0;
      for (const item of batch) {
        const key = item?.id !== undefined ? String(item.id) : JSON.stringify(item);
        if (!seenIds.has(key)) {
          seenIds.add(key);
          items.push(item);
          addedThisPage++;
        }
      }

      const totalCount = Number(res.data?.totalCount ?? res.data?.total ?? 0);
      if (Array.isArray(res.data) || addedThisPage === 0 || batch.length < pageSize) break;
      if (totalCount > 0 && items.length >= totalCount) break;
      page++;
    }

    return items;
  }
}

function buildOrderPutPayload(order, canonicalRefs, overrides = {}) {
  return {
    clientId: Number(order.clientId ?? order.client_id),
    tempId: order.tempId ?? order.temp_id ?? null,
    jobDate: normalizeDateIso(order.jobDate ?? order.job_date),
    shiftOptionId: Number(overrides.shiftOptionId ?? order.shiftOptionId ?? order.shift_option_id ?? canonicalRefs.shift.id),
    startTime: normalizeTime24h(overrides.startTime ?? order.startTime ?? order.start_time, canonicalRefs.shiftStart24h),
    endTime: normalizeTime24h(overrides.endTime ?? order.endTime ?? order.end_time, canonicalRefs.shiftEnd24h),
    certification: overrides.certification ?? canonicalRefs.certification.name,
    specialty: overrides.specialty ?? canonicalRefs.specialty.name,
    orderTypeId: Number(overrides.orderTypeId ?? canonicalRefs.perDiemOrderType?.id ?? order.orderTypeId ?? order.order_type_id),
    ...(order.notes !== undefined && order.notes !== null ? { notes: order.notes } : {}),
  };
}

function buildLongTermOrderPutPayload(ltOrder, canonicalRefs, overrides = {}) {
  return {
    clientId: Number(ltOrder.clientId ?? ltOrder.client_id),
    tempId: ltOrder.tempId ?? ltOrder.temp_id ?? null,
    startDate: normalizeDateIso(ltOrder.startDate ?? ltOrder.start_date),
    endDate: normalizeDateIso(ltOrder.endDate ?? ltOrder.end_date),
    shiftOptionId: Number(overrides.shiftOptionId ?? ltOrder.shiftOptionId ?? ltOrder.shift_option_id ?? canonicalRefs.shift.id),
    startTime: normalizeTime24h(overrides.startTime ?? ltOrder.startTime ?? ltOrder.start_time, canonicalRefs.shiftStart24h),
    endTime: normalizeTime24h(overrides.endTime ?? ltOrder.endTime ?? ltOrder.end_time, canonicalRefs.shiftEnd24h),
    certification: overrides.certification ?? canonicalRefs.certification.name,
    specialty: overrides.specialty ?? canonicalRefs.specialty.name,
    orderTypeId: Number(overrides.orderTypeId ?? canonicalRefs.longTermOrderType?.id ?? ltOrder.orderTypeId ?? ltOrder.order_type_id),
    ...(ltOrder.notes !== undefined && ltOrder.notes !== null ? { notes: ltOrder.notes } : {}),
  };
}

function buildTempPutPayload(tempDetail, overrides = {}) {
  // Preserve all existing editable fields from GET /api/temps/:id and override only what's needed
  const payload = { ...tempDetail, ...overrides };
  delete payload.id;
  delete payload.createdAt;
  delete payload.updatedAt;
  delete payload.created_at;
  delete payload.updated_at;
  return payload;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const origin = getStagingOrigin();

  console.log('========================================================================');
  console.log(`🧹 Staging Lookup Cleanup (${args.execute ? 'EXECUTE MODE' : 'DRY-RUN MODE — NO MUTATIONS'})`);
  console.log(`   Target:   ${origin}`);
  console.log(`   Entities: ${args.entities.join(', ')}`);
  console.log(`   Mode:     ${args.mode}${args.keep.length ? ` | Extra --keep: ${args.keep.join(', ')}` : ''}`);
  console.log('========================================================================\n');

  const api = new StagingApiClient(origin);
  await api.login();
  console.log('🔐 Authenticated against staging API.\n');

  // 1. Load all master lookups + all transactional references in parallel
  //    Note: /api/admin/order-types filters by category (PerDiem vs LongTerm) and
  //    /api/admin/status-options filters by entityType (Client vs Temp), so fetch both tabs.
  console.log('📡 Fetching live staging state (master lookups, temps, clients, orders, long-term orders)...');
  const [
    certifications,
    specialties,
    shifts,
    perDiemOrderTypes,
    longTermOrderTypes,
    clientStatusOptions,
    tempStatusOptions,
    temps,
    clients,
    orders,
    longTermOrders,
  ] = await Promise.all([
    api.fetchAllPages('/api/admin/certifications'),
    api.fetchAllPages('/api/admin/specialties'),
    api.fetchAllPages('/api/admin/shifts'),
    api.fetchAllPages('/api/admin/order-types', { category: 'PerDiem' }),
    api.fetchAllPages('/api/admin/order-types', { category: 'LongTerm' }),
    api.fetchAllPages('/api/admin/status-options', { entityType: 'Client' }),
    api.fetchAllPages('/api/admin/status-options', { entityType: 'Temp' }),
    api.fetchAllPages('/api/temps'),
    api.fetchAllPages('/api/clients'),
    api.fetchAllPages('/api/orders'),
    api.fetchAllPages('/api/long-term-orders'),
  ]);

  const dedupeById = (arr) => {
    const map = new Map();
    for (const item of arr) map.set(String(item.id), item);
    return [...map.values()];
  };
  const orderTypes = dedupeById([...perDiemOrderTypes, ...longTermOrderTypes]);
  const statusOptions = dedupeById([...clientStatusOptions, ...tempStatusOptions]);

  console.log(
    `📊 Staging inventory: ${certifications.length} certifications, ${specialties.length} specialties, ` +
      `${shifts.length} shifts, ${orderTypes.length} order types, ${statusOptions.length} status options | ` +
      `${temps.length} temps, ${clients.length} clients, ${orders.length} orders, ${longTermOrders.length} long-term orders.\n`
  );

  // Resolve canonical Tier 3 baselines
  const canonicalCert = certifications.find((c) => norm(c.name) === norm(CANONICAL_DEFAULTS.certification));
  const canonicalSpec = specialties.find((s) => norm(s.name) === norm(CANONICAL_DEFAULTS.specialty));
  const canonicalShift = shifts.find((s) => norm(s.name) === norm(CANONICAL_DEFAULTS.shift));
  const canonicalPerDiemOT = orderTypes.find(
    (o) => norm(o.category) === 'perdiem' && norm(o.name) === norm(CANONICAL_DEFAULTS.perDiemOrderType)
  );
  const canonicalLongTermOT = orderTypes.find(
    (o) => norm(o.category) === 'longterm' && norm(o.name) === norm(CANONICAL_DEFAULTS.longTermOrderType)
  );

  if (!canonicalCert || !canonicalSpec || !canonicalShift) {
    throw new Error(
      `Missing required canonical baseline(s) on staging: cert=${canonicalCert?.name}, spec=${canonicalSpec?.name}, shift=${canonicalShift?.name}`
    );
  }

  const canonicalRefs = {
    certification: canonicalCert,
    specialty: canonicalSpec,
    shift: canonicalShift,
    shiftStart24h: normalizeTime24h(canonicalShift.startTime ?? canonicalShift.start_time, '07:00'),
    shiftEnd24h: normalizeTime24h(canonicalShift.endTime ?? canonicalShift.end_time, '15:00'),
    perDiemOrderType: canonicalPerDiemOT,
    longTermOrderType: canonicalLongTermOT,
  };

  const extraKeepLower = new Set(args.keep.map(norm));

  function isProtected(entityKey, name) {
    const n = norm(name);
    const tier3 = (PROTECTED_BASELINES[entityKey] || []).map(norm);
    return tier3.includes(n) || extraKeepLower.has(n);
  }

  function findReferences(entityKey, rec) {
    const recName = norm(rec.name);
    const recId = Number(rec.id);

    const linkedTemps = [];
    const linkedClients = [];
    const linkedOrders = [];
    const linkedLongTermOrders = [];

    if (entityKey === 'certifications') {
      for (const t of temps) {
        if (norm(t.certification) === recName) linkedTemps.push(t);
      }
      for (const o of orders) {
        if (norm(o.certification) === recName) linkedOrders.push(o);
      }
      for (const lt of longTermOrders) {
        if (norm(lt.certification) === recName) linkedLongTermOrders.push(lt);
      }
    } else if (entityKey === 'specialties') {
      for (const t of temps) {
        if (norm(t.specialty) === recName) linkedTemps.push(t);
      }
      for (const o of orders) {
        if (norm(o.specialty) === recName) linkedOrders.push(o);
      }
      for (const lt of longTermOrders) {
        if (norm(lt.specialty) === recName) linkedLongTermOrders.push(lt);
      }
    } else if (entityKey === 'shifts') {
      for (const o of orders) {
        const sid = Number(o.shiftOptionId ?? o.shift_option_id ?? o.shiftId ?? o.shift_id);
        if (sid === recId || norm(o.shiftName ?? o.shift_name ?? o.shift) === recName) {
          linkedOrders.push(o);
        }
      }
      for (const lt of longTermOrders) {
        const sid = Number(lt.shiftOptionId ?? lt.shift_option_id ?? lt.shiftId ?? lt.shift_id);
        if (sid === recId || norm(lt.shiftName ?? lt.shift_name ?? lt.shift) === recName) {
          linkedLongTermOrders.push(lt);
        }
      }
    } else if (entityKey === 'order-types') {
      for (const o of orders) {
        const oid = Number(o.orderTypeId ?? o.order_type_id);
        if (oid === recId || norm(o.orderTypeName ?? o.order_type_name) === recName) {
          linkedOrders.push(o);
        }
      }
      for (const lt of longTermOrders) {
        const oid = Number(lt.orderTypeId ?? lt.order_type_id);
        if (oid === recId || norm(lt.orderTypeName ?? lt.order_type_name) === recName) {
          linkedLongTermOrders.push(lt);
        }
      }
    } else if (entityKey === 'status-options') {
      const entityType = norm(rec.entityType ?? rec.entity_type ?? rec.category);
      if (!entityType || entityType === 'temp') {
        for (const t of temps) {
          if (norm(t.status) === recName) linkedTemps.push(t);
        }
      }
      if (!entityType || entityType === 'client') {
        for (const c of clients) {
          if (norm(c.status) === recName) linkedClients.push(c);
        }
      }
    }

    const voidedOrders = linkedOrders.filter((o) => norm(o.status) === 'voided');
    const editableOrders = linkedOrders.filter((o) => norm(o.status) !== 'voided');
    const voidedLtOrders = linkedLongTermOrders.filter((o) => norm(o.status) === 'voided');
    const editableLtOrders = linkedLongTermOrders.filter((o) => norm(o.status) !== 'voided');

    return {
      linkedTemps,
      linkedClients,
      editableOrders,
      voidedOrders,
      editableLtOrders,
      voidedLtOrders,
    };
  }

  const ENTITY_CONFIG = {
    certifications: { label: 'Certifications', endpoint: '/api/admin/certifications', records: certifications },
    specialties: { label: 'Specialties', endpoint: '/api/admin/specialties', records: specialties },
    shifts: { label: 'Shifts', endpoint: '/api/admin/shifts', records: shifts },
    'order-types': { label: 'Order Types', endpoint: '/api/admin/order-types', records: orderTypes },
    'status-options': { label: 'Status Options', endpoint: '/api/admin/status-options', records: statusOptions },
  };

  const summary = {
    protected: 0,
    skippedNonTest: 0,
    directDelete: 0,
    unlinkThenDelete: 0,
    blockedByVoided: 0,
    executedDeleted: 0,
    executedUnlinkedOrders: 0,
    executedUnlinkedLtOrders: 0,
    executedUnlinkedTemps: 0,
    executedDeactivated: 0,
    errors: [],
  };

  for (const entityKey of args.entities) {
    const cfg = ENTITY_CONFIG[entityKey];
    console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    console.log(`📂 ${cfg.label} (${cfg.records.length} total)`);
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

    const protectedRows = [];
    const reviewRows = [];
    const directDeleteRows = [];
    const unlinkDeleteRows = [];
    const voidedBlockedRows = [];

    for (const rec of cfg.records) {
      if (isProtected(entityKey, rec.name)) {
        protectedRows.push(rec);
        summary.protected++;
        continue;
      }

      const isTestLike = looksLikeTestRecord(rec.name);
      if (args.mode === 'pattern' && !isTestLike) {
        const refs = findReferences(entityKey, rec);
        reviewRows.push({ rec, refs });
        summary.skippedNonTest++;
        continue;
      }

      const refs = findReferences(entityKey, rec);
      const totalLinks =
        refs.linkedTemps.length +
        refs.linkedClients.length +
        refs.editableOrders.length +
        refs.voidedOrders.length +
        refs.editableLtOrders.length +
        refs.voidedLtOrders.length;

      if (totalLinks === 0) {
        directDeleteRows.push({ rec, refs });
        summary.directDelete++;
      } else if (refs.voidedOrders.length > 0 || refs.voidedLtOrders.length > 0) {
        voidedBlockedRows.push({ rec, refs });
        summary.blockedByVoided++;
      } else {
        unlinkDeleteRows.push({ rec, refs });
        summary.unlinkThenDelete++;
      }
    }

    console.log(`  🛡️  Protected Baselines (KEEP): ${protectedRows.length}`);
    for (const r of protectedRows) {
      console.log(`       • #${r.id} "${r.name}" (${r.status || 'Active'})`);
    }

    if (reviewRows.length > 0) {
      console.log(`\n  👀 Non-Test / Human-Named Records (SKIPPED in --mode=pattern — review & use --keep or --mode=allowlist): ${reviewRows.length}`);
      for (const { rec, refs } of reviewRows) {
        const linkNote = formatRefSummary(refs);
        console.log(`       • #${rec.id} "${rec.name}" (${rec.status || 'Active'})${linkNote ? ` — ${linkNote}` : ' — unlinked'}`);
      }
    }

    console.log(`\n  🗑️  DIRECT_DELETE (0 links): ${directDeleteRows.length}`);
    for (const { rec } of directDeleteRows) {
      console.log(`       • #${rec.id} "${rec.name}" (${rec.status || 'Active'})`);
    }

    console.log(`\n  🔗 UNLINK_THEN_DELETE (linked to editable Temps/Orders — will reassign to defaults, then delete): ${unlinkDeleteRows.length}`);
    for (const { rec, refs } of unlinkDeleteRows) {
      console.log(`       • #${rec.id} "${rec.name}" (${rec.status || 'Active'}) — ${formatRefSummary(refs)}`);
    }

    console.log(`\n  ⛔ BLOCKED_BY_VOIDED_ORDER (Voided orders cannot be edited via PUT): ${voidedBlockedRows.length}`);
    for (const { rec, refs } of voidedBlockedRows) {
      console.log(`       • #${rec.id} "${rec.name}" (${rec.status || 'Active'}) — ${formatRefSummary(refs)}`);
    }

    if (!args.execute) {
      continue;
    }

    // ─── EXECUTE MODE ────────────────────────────────────────────────────────
    console.log(`\n  ⚡ Executing cleanup for ${cfg.label}...`);

    // A. Direct deletes
    for (const { rec } of directDeleteRows) {
      const res = await api.request('DELETE', `${cfg.endpoint}/${rec.id}`);
      if (res.ok || res.status === 404) {
        summary.executedDeleted++;
        console.log(`     ✅ Deleted #${rec.id} "${rec.name}"`);
      } else {
        const msg = `DELETE ${cfg.endpoint}/${rec.id} ("${rec.name}") returned ${res.status}: ${JSON.stringify(res.data)}`;
        summary.errors.push(msg);
        console.log(`     ⚠️  ${msg}`);
      }
    }

    // B. Unlink-then-delete
    for (const { rec, refs } of unlinkDeleteRows) {
      let unlinkOk = true;

      // 1. Reassign editable Per Diem Orders
      for (const order of refs.editableOrders) {
        const overrides = {};
        if (entityKey === 'certifications') {
          overrides.certification = canonicalRefs.certification.name;
          overrides.specialty = canonicalRefs.specialty.name;
        } else if (entityKey === 'specialties') {
          overrides.certification = canonicalRefs.certification.name;
          overrides.specialty = canonicalRefs.specialty.name;
        } else if (entityKey === 'shifts') {
          overrides.shiftOptionId = canonicalRefs.shift.id;
          overrides.startTime = canonicalRefs.shiftStart24h;
          overrides.endTime = canonicalRefs.shiftEnd24h;
        } else if (entityKey === 'order-types' && canonicalRefs.perDiemOrderType) {
          overrides.orderTypeId = canonicalRefs.perDiemOrderType.id;
        }

        const fullRes = await api.request('GET', `/api/orders/${order.id}`);
        const fullOrder = fullRes.ok && fullRes.data ? fullRes.data : order;
        const payload = buildOrderPutPayload(fullOrder, canonicalRefs, overrides);
        const putRes = await api.request('PUT', `/api/orders/${order.id}`, payload);
        if (putRes.ok) {
          summary.executedUnlinkedOrders++;
          Object.assign(order, overrides);
          console.log(`     🔄 Reassigned Order #${order.id} -> defaults (unlinked from "${rec.name}")`);
        } else {
          unlinkOk = false;
          const msg = `PUT /api/orders/${order.id} failed (${putRes.status}): ${JSON.stringify(putRes.data)}`;
          summary.errors.push(msg);
          console.log(`     ⚠️  ${msg}`);
        }
      }

      // 2. Reassign editable Long-Term Orders
      for (const ltOrder of refs.editableLtOrders) {
        const overrides = {};
        if (entityKey === 'certifications' || entityKey === 'specialties') {
          overrides.certification = canonicalRefs.certification.name;
          overrides.specialty = canonicalRefs.specialty.name;
        } else if (entityKey === 'shifts') {
          overrides.shiftOptionId = canonicalRefs.shift.id;
          overrides.startTime = canonicalRefs.shiftStart24h;
          overrides.endTime = canonicalRefs.shiftEnd24h;
        } else if (entityKey === 'order-types' && canonicalRefs.longTermOrderType) {
          overrides.orderTypeId = canonicalRefs.longTermOrderType.id;
        }

        const fullRes = await api.request('GET', `/api/long-term-orders/${ltOrder.id}`);
        const fullLt = fullRes.ok && fullRes.data ? fullRes.data : ltOrder;
        const payload = buildLongTermOrderPutPayload(fullLt, canonicalRefs, overrides);
        const putRes = await api.request('PUT', `/api/long-term-orders/${ltOrder.id}`, payload);
        if (putRes.ok) {
          summary.executedUnlinkedLtOrders++;
          Object.assign(ltOrder, overrides);
          console.log(`     🔄 Reassigned Long-Term Order #${ltOrder.id} -> defaults (unlinked from "${rec.name}")`);
        } else {
          unlinkOk = false;
          const msg = `PUT /api/long-term-orders/${ltOrder.id} failed (${putRes.status}): ${JSON.stringify(putRes.data)}`;
          summary.errors.push(msg);
          console.log(`     ⚠️  ${msg}`);
        }
      }

      // 3. Reassign linked Temps (or delete test Temp if --delete-test-temps)
      for (const temp of refs.linkedTemps) {
        const overrides = {};
        if (entityKey === 'certifications' || entityKey === 'specialties') {
          overrides.certification = canonicalRefs.certification.name;
          overrides.specialty = canonicalRefs.specialty.name;
        } else if (entityKey === 'status-options') {
          overrides.status = CANONICAL_DEFAULTS.tempStatus;
        }

        const fullRes = await api.request('GET', `/api/temps/${temp.id}`);
        if (!fullRes.ok || !fullRes.data) {
          unlinkOk = false;
          summary.errors.push(`GET /api/temps/${temp.id} failed (${fullRes.status})`);
          continue;
        }
        const payload = buildTempPutPayload(fullRes.data, overrides);
        const putRes = await api.request('PUT', `/api/temps/${temp.id}`, payload);
        if (putRes.ok) {
          summary.executedUnlinkedTemps++;
          Object.assign(temp, overrides);
          console.log(`     🔄 Reassigned Temp #${temp.id} -> defaults (unlinked from "${rec.name}")`);
        } else {
          unlinkOk = false;
          const msg = `PUT /api/temps/${temp.id} failed (${putRes.status}): ${JSON.stringify(putRes.data)}`;
          summary.errors.push(msg);
          console.log(`     ⚠️  ${msg}`);
        }
      }

      // 4. Now delete the unlinked lookup
      if (unlinkOk) {
        const delRes = await api.request('DELETE', `${cfg.endpoint}/${rec.id}`);
        if (delRes.ok || delRes.status === 404) {
          summary.executedDeleted++;
          console.log(`     ✅ Deleted #${rec.id} "${rec.name}" after unlinking`);
        } else {
          const msg = `DELETE ${cfg.endpoint}/${rec.id} ("${rec.name}") after unlink returned ${delRes.status}: ${JSON.stringify(delRes.data)}`;
          summary.errors.push(msg);
          console.log(`     ⚠️  ${msg}`);
        }
      }
    }

    // C. Optional deactivate for Voided-order-blocked records
    if (args.deactivateBlocked && voidedBlockedRows.length > 0) {
      for (const { rec } of voidedBlockedRows) {
        if (norm(rec.status) === 'inactive' || norm(rec.status) === 'hidden') continue;
        if (entityKey === 'certifications') {
          const putRes = await api.request('PUT', `/api/admin/certifications/${rec.id}`, {
            name: rec.name,
            status: 'Inactive',
            specialties: Array.isArray(rec.mappedSpecialties)
              ? rec.mappedSpecialties
              : Array.isArray(rec.specialties)
                ? rec.specialties
                : [],
          });
          if (putRes.ok) {
            summary.executedDeactivated++;
            console.log(`     💤 Deactivated Voided-order-blocked Certification #${rec.id} "${rec.name}"`);
          } else {
            summary.errors.push(`Deactivate cert #${rec.id} failed (${putRes.status}): ${JSON.stringify(putRes.data)}`);
          }
        } else if (entityKey === 'specialties') {
          const putRes = await api.request('PUT', `/api/admin/specialties/${rec.id}`, {
            name: rec.name,
            certificationMapping: rec.certificationMapping ?? rec.certification_mapping ?? '',
            status: 'Inactive',
          });
          if (putRes.ok) {
            summary.executedDeactivated++;
            console.log(`     💤 Deactivated Voided-order-blocked Specialty #${rec.id} "${rec.name}"`);
          } else {
            summary.errors.push(`Deactivate specialty #${rec.id} failed (${putRes.status}): ${JSON.stringify(putRes.data)}`);
          }
        } else if (entityKey === 'order-types') {
          const putRes = await api.request('PUT', `/api/admin/order-types/${rec.id}`, {
            category: rec.category,
            name: rec.name,
            status: 'Hidden',
            isDefault: false,
            ...(rec.shiftOrderTypeDefault !== undefined ? { shiftOrderTypeDefault: rec.shiftOrderTypeDefault } : {}),
          });
          if (putRes.ok) {
            summary.executedDeactivated++;
            console.log(`     💤 Hid Voided-order-blocked Order Type #${rec.id} "${rec.name}"`);
          } else {
            summary.errors.push(`Hide order-type #${rec.id} failed (${putRes.status}): ${JSON.stringify(putRes.data)}`);
          }
        }
      }
    }
  }

  console.log('\n========================================================================');
  console.log(`📋 SUMMARY (${args.execute ? 'EXECUTED' : 'DRY-RUN'})`);
  console.log(`   🛡️  Protected baselines kept:      ${summary.protected}`);
  console.log(`   👀 Non-test skipped (review):     ${summary.skippedNonTest}`);
  console.log(`   🗑️  Direct delete candidates:      ${summary.directDelete}`);
  console.log(`   🔗 Unlink-then-delete candidates: ${summary.unlinkThenDelete}`);
  console.log(`   ⛔ Blocked by Voided orders:      ${summary.blockedByVoided}`);
  if (args.execute) {
    console.log(`   ✅ Total records deleted:         ${summary.executedDeleted}`);
    console.log(`   🔄 Orders reassigned:             ${summary.executedUnlinkedOrders}`);
    console.log(`   🔄 Long-Term Orders reassigned:   ${summary.executedUnlinkedLtOrders}`);
    console.log(`   🔄 Temps reassigned:              ${summary.executedUnlinkedTemps}`);
    if (summary.executedDeactivated > 0) {
      console.log(`   💤 Blocked records deactivated:   ${summary.executedDeactivated}`);
    }
    if (summary.errors.length > 0) {
      console.log(`   ⚠️  Errors (${summary.errors.length}):`);
      for (const err of summary.errors) console.log(`       - ${err}`);
    }
  } else {
    console.log('\n💡 Next step: review the lists above, then re-run with --execute (and optional --keep=... or --mode=allowlist).');
  }
  console.log('========================================================================');
}

function formatRefSummary(refs) {
  const parts = [];
  if (refs.linkedTemps.length) parts.push(`Temps:[${refs.linkedTemps.map((t) => `#${t.id}`).join(',')}]`);
  if (refs.linkedClients.length) parts.push(`Clients:[${refs.linkedClients.map((c) => `#${c.id}`).join(',')}]`);
  if (refs.editableOrders.length) parts.push(`Orders(editable):[${refs.editableOrders.map((o) => `#${o.id}`).join(',')}]`);
  if (refs.voidedOrders.length) parts.push(`Orders(VOIDED):[${refs.voidedOrders.map((o) => `#${o.id}`).join(',')}]`);
  if (refs.editableLtOrders.length) parts.push(`LongTerm(editable):[${refs.editableLtOrders.map((o) => `#${o.id}`).join(',')}]`);
  if (refs.voidedLtOrders.length) parts.push(`LongTerm(VOIDED):[${refs.voidedLtOrders.map((o) => `#${o.id}`).join(',')}]`);
  return parts.join(' | ');
}

main().catch((err) => {
  console.error(`❌ Cleanup failed: ${err.message}`);
  process.exit(1);
});
