#!/usr/bin/env node
/**
 * Standalone Staging Readiness & Spin-Up Script (Render + Neon)
 * Usage: npm run staging:check
 */

const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.resolve(__dirname, '../.env') });
const { Pool } = require('pg');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

function getOrigin() {
  const raw = (process.env.BASE_URL || process.env.URL || '').trim();
  if (!raw) {
    throw new Error('Missing URL or BASE_URL in .env');
  }
  const parsed = new URL(raw);
  if (LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Localhost target ("${raw}") is blocked. Point URL in .env to Render staging.`);
  }
  return parsed.origin;
}

async function fetchWithTimeout(url, timeoutMs, method = 'GET') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { method, redirect: 'follow', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function waitForRender(origin, maxWaitMs, label) {
  const startedAt = Date.now();
  let attempt = 0;

  while (Date.now() - startedAt < maxWaitMs) {
    attempt++;
    try {
      const uiRes = await fetchWithTimeout(`${origin}/login`, 25_000);
      const apiRes = uiRes.status >= 200 && uiRes.status < 500
        ? await fetchWithTimeout(`${origin}/api/temps`, 25_000)
        : null;

      if (uiRes.status >= 200 && uiRes.status < 500 && apiRes && apiRes.status < 500) {
        const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
        console.log(`✅ Render Staging ready (${origin}) — UI HTTP ${uiRes.status}, API HTTP ${apiRes.status} in ${elapsed}s [${label}, attempt ${attempt}]`);
        return true;
      }

      const detail = apiRes ? `API HTTP ${apiRes.status}` : `UI HTTP ${uiRes.status}`;
      console.log(`⏳ Waiting for Render spin-up (${detail}, attempt ${attempt})...`);
    } catch (err) {
      console.log(`⏳ Waiting for Render spin-up (attempt ${attempt}): ${err.message}`);
    }

    await new Promise((r) => setTimeout(r, 4_000));
  }
  return false;
}

async function main() {
  const origin = getOrigin();
  const wakeTimeoutMs = Number(process.env.STAGING_WAKEUP_TIMEOUT_MS || 120_000);
  console.log(`🔍 Checking Render staging accessibility: ${origin}`);

  let ready = await waitForRender(origin, wakeTimeoutMs, 'spin-up');

  const deployHook = (process.env.RENDER_DEPLOY_HOOK_URL || '').trim();
  if (!ready && deployHook) {
    console.log('🚀 Staging unreachable — triggering Render Deploy Hook...');
    const res = await fetchWithTimeout(deployHook, 20_000, 'POST');
    if (!res.ok) {
      throw new Error(`Render Deploy Hook failed with HTTP ${res.status}`);
    }
    ready = await waitForRender(origin, 180_000, 'redeploy');
  }

  if (!ready) {
    throw new Error(`Staging (${origin}) did not become ready within ${wakeTimeoutMs / 1000}s.`);
  }

  if ((process.env.DATABASE_URL || '').trim()) {
    const connStr = process.env.DATABASE_URL.replace(/([?&])sslmode=require(&|$)/i, '$1sslmode=verify-full$2');
    const pool = new Pool({
      connectionString: connStr,
      connectionTimeoutMillis: 30_000,
    });
    const client = await pool.connect();
    try {
      await client.query('BEGIN TRANSACTION READ ONLY');
      const res = await client.query('SELECT current_database() AS database, NOW()::text AS server_time');
      const tablesRes = await client.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
      );
      await client.query('COMMIT');
      console.log(`✅ Neon PostgreSQL connected (READ-ONLY) — db: ${res.rows[0].database}, time: ${res.rows[0].server_time}`);
      console.log(`📋 Public tables (${tablesRes.rows.length}): ${tablesRes.rows.map((r) => r.table_name).join(', ')}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
      await pool.end();
    }
  }
}

main().catch((err) => {
  console.error(`❌ Staging check failed: ${err.message}`);
  process.exit(1);
});
