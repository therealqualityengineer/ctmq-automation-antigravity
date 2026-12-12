import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export type AuthRole = 'admin' | string;

export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
}

export interface StoredOrigin {
  origin: string;
  localStorage: Array<{ name: string; value: string }>;
}

export interface RoleStorageState {
  cookies: StoredCookie[];
  origins: StoredOrigin[];
}

export const AUTH_DIR = path.resolve(__dirname, '../.auth');
export const LEGACY_COOKIE_FILE = path.resolve(__dirname, '../.auth_cookies.json');

/**
 * Resolve the immutable per-role storageState file path (e.g. `.auth/admin.json`).
 */
export function getRoleStoragePath(role: AuthRole = 'admin'): string {
  const safeRole = String(role || 'admin')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return path.join(AUTH_DIR, `${safeRole || 'admin'}.json`);
}

export function cookiesMatchHostname(cookies: StoredCookie[], expectedHostname: string): boolean {
  if (!Array.isArray(cookies) || cookies.length === 0) return false;
  const expected = expectedHostname.toLowerCase();
  return cookies.every((c) => {
    const domain = String(c?.domain || '')
      .replace(/^\./, '')
      .toLowerCase();
    return Boolean(domain) && (domain === expected || expected.endsWith(`.${domain}`));
  });
}

/**
 * Read a role's immutable `storageState` file if it exists, is valid JSON, and matches the staging host.
 */
export function readValidRoleStorageState(
  role: AuthRole,
  expectedHostname: string
): RoleStorageState | null {
  const filePath = getRoleStoragePath(role);
  if (!fs.existsSync(filePath)) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as RoleStorageState;
    if (!parsed || !Array.isArray(parsed.cookies) || parsed.cookies.length === 0) {
      return null;
    }
    if (!cookiesMatchHostname(parsed.cookies, expectedHostname)) {
      return null;
    }
    return {
      cookies: parsed.cookies,
      origins: Array.isArray(parsed.origins) ? parsed.origins : []
    };
  } catch {
    return null;
  }
}

/**
 * Atomically write a role's `storageState` file via temp file + rename so concurrent
 * Playwright workers never read a partially written file.
 */
export function writeRoleStorageStateAtomic(role: AuthRole, state: RoleStorageState): string {
  if (!fs.existsSync(AUTH_DIR)) {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
  }
  const targetPath = getRoleStoragePath(role);
  const tmpSuffix = `${process.pid}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const tmpPath = `${targetPath}.${tmpSuffix}.tmp`;

  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpPath, targetPath);
  return targetPath;
}

/**
 * Prune any `.auth/*.json` files (and legacy `.auth_cookies.json`) that do not belong
 * to the configured staging hostname or contain corrupted JSON.
 */
export function pruneStaleAuthStates(expectedHostname: string): number {
  let removed = 0;

  // Clean up legacy mutable cookie file if present
  if (fs.existsSync(LEGACY_COOKIE_FILE)) {
    try {
      fs.unlinkSync(LEGACY_COOKIE_FILE);
      removed++;
    } catch {
      // ignore
    }
  }

  if (!fs.existsSync(AUTH_DIR)) return removed;

  for (const entry of fs.readdirSync(AUTH_DIR)) {
    if (!entry.endsWith('.json')) continue;
    const fullPath = path.join(AUTH_DIR, entry);
    const role = entry.replace(/\.json$/, '');
    const valid = readValidRoleStorageState(role, expectedHostname);
    if (!valid) {
      try {
        fs.unlinkSync(fullPath);
        removed++;
      } catch {
        // ignore
      }
    }
  }

  return removed;
}
