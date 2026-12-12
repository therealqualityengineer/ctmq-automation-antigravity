import { getStagingHostname, getStagingOrigin } from './envConfig';
import { closeDbPool, verifyDbConnection } from './dbClient';
import { pruneStaleAuthStates } from './authStorage';

/**
 * Clears any stale `.auth/*.json` storageState files (or legacy `.auth_cookies.json`)
 * if they belong to a different domain.
 */
function pruneMismatchedCookies(expectedHostname: string): void {
  const removed = pruneStaleAuthStates(expectedHostname);
  if (removed > 0) {
    console.log(`[GlobalSetup] Pruned ${removed} stale/legacy auth state file(s) for ${expectedHostname}.`);
  }
}

async function fetchWithTimeout(url: string, timeoutMs: number, method: 'GET' | 'POST' = 'GET'): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method,
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks whether both the SPA frontend (/login) and the ASP.NET Core backend (/api/*)
 * are responding on Render. An unauthenticated GET to /api/temps returns 401 when the
 * backend container is awake (whereas 502/503/504 indicates Render is still booting).
 */
async function probeStagingReadiness(origin: string, timeoutMs = 25_000): Promise<{ ready: boolean; detail: string }> {
  const uiRes = await fetchWithTimeout(`${origin}/login`, timeoutMs);
  if (uiRes.status < 200 || uiRes.status >= 500) {
    return { ready: false, detail: `UI /login returned HTTP ${uiRes.status}` };
  }

  const apiRes = await fetchWithTimeout(`${origin}/api/temps`, timeoutMs);
  if (apiRes.status >= 500) {
    return { ready: false, detail: `API /api/temps returned HTTP ${apiRes.status}` };
  }

  return { ready: true, detail: `UI HTTP ${uiRes.status}, API HTTP ${apiRes.status}` };
}

async function waitForStagingAwake(origin: string, maxWaitMs: number, phaseLabel: string): Promise<boolean> {
  const pollIntervalMs = 4_000;
  const startedAt = Date.now();
  let attempt = 0;

  while (Date.now() - startedAt < maxWaitMs) {
    attempt++;
    try {
      const probe = await probeStagingReadiness(origin, 25_000);
      if (probe.ready) {
        const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
        console.log(
          `[GlobalSetup] Staging is UP and ready (${probe.detail}) in ${elapsedSec}s [${phaseLabel}, attempt ${attempt}].`
        );
        return true;
      }

      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(0);
      console.log(
        `[GlobalSetup] Render spinning up (${probe.detail}, ${elapsedSec}s elapsed, attempt ${attempt})...`
      );
    } catch (err) {
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(0);
      console.log(
        `[GlobalSetup] Waiting for Render spin-up (${elapsedSec}s elapsed, attempt ${attempt}): ${(err as Error).message}`
      );
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  return false;
}

/**
 * Playwright Global Setup Hook (runs automatically before every test run):
 * 1. Validates that tests target Render staging (blocks localhost).
 * 2. Prunes stale cookies from mismatched domains.
 * 3. Fast check: verifies if Render staging UI + API are already awake.
 * 4. Cold-start spin-up: on Render free tier, HTTP traffic automatically wakes an idle
 *    container (~50s+). Polls until both UI & API are healthy.
 * 5. Optional Render Deploy Hook fallback: if still unreachable AND RENDER_DEPLOY_HOOK_URL
 *    is set in .env, triggers a Render build/deploy and waits for the service to come online.
 * 6. Wakes & verifies Neon PostgreSQL compute if DATABASE_URL is configured.
 */
export async function ensureStagingReady(): Promise<void> {
  const origin = getStagingOrigin();
  const hostname = getStagingHostname();
  pruneMismatchedCookies(hostname);

  const wakeTimeoutMs = Number(process.env.STAGING_WAKEUP_TIMEOUT_MS || 120_000);
  console.log(`[GlobalSetup] Checking staging accessibility: ${origin}`);

  // Fast probe + automatic Render free-tier idle spin-up
  let isReady = await waitForStagingAwake(origin, wakeTimeoutMs, 'spin-up');

  // Optional fallback: trigger Render Deploy Hook if configured and service stayed down
  const deployHookUrl = (process.env.RENDER_DEPLOY_HOOK_URL || '').trim();
  if (!isReady && deployHookUrl) {
    console.log('[GlobalSetup] Staging remained unreachable. Triggering Render Deploy Hook to rebuild & spin up...');
    const hookRes = await fetchWithTimeout(deployHookUrl, 20_000, 'POST');
    if (!hookRes.ok) {
      throw new Error(
        `[GlobalSetup] Render Deploy Hook failed with HTTP ${hookRes.status}. Check RENDER_DEPLOY_HOOK_URL in .env.`
      );
    }
    console.log('[GlobalSetup] Render Deploy Hook triggered. Waiting up to 3 minutes for build & spin-up...');
    isReady = await waitForStagingAwake(origin, 180_000, 'redeploy');
  }

  if (!isReady) {
    throw new Error(
      `[GlobalSetup] Staging environment (${origin}) is not accessible after ${wakeTimeoutMs / 1000}s. ` +
        `Check Render deploy status (or configure RENDER_DEPLOY_HOOK_URL in .env to auto-trigger a rebuild when down).`
    );
  }

  // Wake Neon PostgreSQL serverless compute if DATABASE_URL is present
  if ((process.env.DATABASE_URL || '').trim()) {
    try {
      const dbInfo = await verifyDbConnection();
      console.log(`[GlobalSetup] Neon PostgreSQL awake (db: ${dbInfo.database}, server time: ${dbInfo.now}).`);
    } finally {
      await closeDbPool();
    }
  }
}

export default ensureStagingReady;
