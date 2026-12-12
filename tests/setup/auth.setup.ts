import { test as setup, expect } from '@playwright/test';
import { authData } from '../../test-data/authData';
import { getStagingHostname, getStagingOrigin } from '../../utils/envConfig';
import {
  readValidRoleStorageState,
  writeRoleStorageStateAtomic,
  type RoleStorageState
} from '../../utils/authStorage';

/**
 * Phase 9.1 — Worker-Safe Auth Setup Project (`tests/setup/auth.setup.ts`)
 *
 * Authenticates ONCE before parallel Playwright workers start and atomically writes
 * an immutable per-role `storageState` file to `.auth/admin.json`.
 *
 * Workers consume `.auth/admin.json` strictly read-only via `fixtures/customFixtures.ts`,
 * eliminating concurrent `.auth_cookies.json` write races and login 429 bursts under
 * high worker counts or parallel CI shards, while keeping unauthenticated specs isolated.
 */
setup('authenticate admin role and persist immutable storageState', async ({ page, context }) => {
  const stagingOrigin = getStagingOrigin();
  const stagingHost = getStagingHostname();

  // Fast path: reuse existing .auth/admin.json if still valid against /api/auth/me
  const existing = readValidRoleStorageState('admin', stagingHost);
  if (existing && !process.env.FORCE_AUTH_REFRESH) {
    await context.addCookies(existing.cookies);
    const meRes = await page.request.get(`${stagingOrigin}/api/auth/me`).catch(() => null);
    if (meRes && meRes.status() === 200) {
      return;
    }
    await context.clearCookies();
  }

  // Perform clean API login with 429 rate-limit backoff
  let lastStatus = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const loginRes = await page.request.post(`${stagingOrigin}/api/auth/login`, {
      data: {
        username: authData.validUser.username,
        password: authData.validUser.password
      }
    });
    lastStatus = loginRes.status();
    if (lastStatus === 200) {
      break;
    }
    if (lastStatus === 429 || lastStatus >= 500) {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      continue;
    }
    break;
  }

  expect(lastStatus, `Admin auth setup failed against ${stagingOrigin}/api/auth/login`).toBe(200);

  // Confirm authenticated session before persisting
  const meRes = await page.request.get(`${stagingOrigin}/api/auth/me`);
  expect(meRes.status(), 'Authenticated /api/auth/me check failed').toBe(200);

  const storageState = (await context.storageState()) as RoleStorageState;
  expect(storageState.cookies.length, 'Expected auth cookies after login').toBeGreaterThan(0);

  writeRoleStorageStateAtomic('admin', storageState);
});
