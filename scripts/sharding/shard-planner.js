#!/usr/bin/env node
/**
 * Phase 9.2 — Historical Timing Ledger & Duration-Balanced Shard Planner
 * (`scripts/sharding/shard-planner.js`)
 *
 * Replaces naive alphabetical `--shard=X/N` splitting with Greedy LPT
 * (Longest Processing Time first) bin-packing backed by `.context/test-timings.json`
 * (EWMA smoothed across runs).
 *
 * CLI usage:
 *   node scripts/sharding/shard-planner.js sync [--json]
 *   node scripts/sharding/shard-planner.js plan --shards 4 [--tag @smoke] [--module orders] [--json]
 *   node scripts/sharding/shard-planner.js run --shard 1/4 [--tag @smoke] [--dry-run] [--workers 2]
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '../../');
const TESTS_DIR = path.join(REPO_ROOT, 'tests');
const TIMINGS_PATH = path.join(REPO_ROOT, '.context', 'test-timings.json');
const EXP_STORE_PATH = path.join(REPO_ROOT, '.context', 'experience-store.jsonl');
const REPORT_SUMMARY_PATH = path.join(REPO_ROOT, 'reports', 'test-summary.json');

const DEFAULT_MS_PER_TEST = 5500;
const EWMA_ALPHA = 0.3;

function relPath(abs) {
  return path.relative(REPO_ROOT, abs).replace(/\\/g, '/');
}

function collectSpecFiles(dir = TESTS_DIR, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'setup') continue;
      collectSpecFiles(abs, out);
    } else if (entry.isFile() && entry.name.endsWith('.spec.ts')) {
      out.push(relPath(abs));
    }
  }
  return out.sort();
}

function inspectSpecMetadata(specRel) {
  const abs = path.join(REPO_ROOT, specRel);
  const src = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
  const testMatches = src.match(/\btest\s*\(\s*['"`]/g) || [];
  const tags = Array.from(new Set(src.match(/@[A-Za-z0-9:_-]+/g) || []));
  const parts = specRel.split('/');
  const moduleName = parts.length >= 2 ? parts[1] : 'common';
  return {
    spec: specRel,
    module: moduleName,
    testCount: Math.max(1, testMatches.length),
    tags
  };
}

function loadTimingsLedger(timingsPath = TIMINGS_PATH) {
  if (!fs.existsSync(timingsPath)) {
    return {
      version: 1,
      updatedAt: null,
      defaultMsPerTest: DEFAULT_MS_PER_TEST,
      specs: {}
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(timingsPath, 'utf8'));
    return {
      version: parsed.version || 1,
      updatedAt: parsed.updatedAt || null,
      defaultMsPerTest: parsed.defaultMsPerTest || DEFAULT_MS_PER_TEST,
      specs: parsed.specs || {}
    };
  } catch {
    return {
      version: 1,
      updatedAt: null,
      defaultMsPerTest: DEFAULT_MS_PER_TEST,
      specs: {}
    };
  }
}

function saveTimingsLedger(ledger, timingsPath = TIMINGS_PATH) {
  const dir = path.dirname(timingsPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  ledger.updatedAt = new Date().toISOString();
  fs.writeFileSync(timingsPath, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
  return ledger;
}

/**
 * Update a single spec's EWMA duration in `.context/test-timings.json`.
 */
function recordSpecDuration(specRel, observedMs, testCount, options = {}) {
  const timingsPath = options.timingsPath || TIMINGS_PATH;
  const normSpec = String(specRel || '').replace(/\\/g, '/').replace(/:\d+:\d+$/, '');
  if (!normSpec.endsWith('.spec.ts')) return null;

  const ledger = loadTimingsLedger(timingsPath);
  const prev = ledger.specs[normSpec];
  const validMs = Math.max(500, Math.round(Number(observedMs) || 0));
  const ewmaMs = prev && prev.avgDurationMs > 0
    ? Math.round((1 - EWMA_ALPHA) * prev.avgDurationMs + EWMA_ALPHA * validMs)
    : validMs;

  ledger.specs[normSpec] = {
    avgDurationMs: ewmaMs,
    lastDurationMs: validMs,
    testCount: testCount || prev?.testCount || 1,
    samples: (prev?.samples || 0) + 1,
    source: options.source || 'runtime',
    updatedAt: new Date().toISOString()
  };

  saveTimingsLedger(ledger, timingsPath);
  return ledger.specs[normSpec];
}

/**
 * Synchronize `.context/test-timings.json` across all discovered specs using:
 *   1. Existing ledger history
 *   2. `.context/experience-store.jsonl` observed test durations
 *   3. Latest `reports/test-summary.json` (if present and non-empty)
 *   4. Static test-count fallback (`testCount * DEFAULT_MS_PER_TEST`) for unseen specs
 */
function syncTimingsLedger(options = {}) {
  const timingsPath = options.timingsPath || TIMINGS_PATH;
  const ledger = loadTimingsLedger(timingsPath);
  const allSpecs = collectSpecFiles();

  // Aggregate observed durations from experience-store.jsonl
  const expDurations = new Map();
  if (fs.existsSync(EXP_STORE_PATH)) {
    const lines = fs.readFileSync(EXP_STORE_PATH, 'utf8').split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      try {
        const rec = JSON.parse(line);
        if (!rec.spec || !rec.durationMs || rec.durationMs <= 0) continue;
        const norm = String(rec.spec).replace(/\\/g, '/').replace(/:\d+:\d+$/, '');
        if (!expDurations.has(norm)) expDurations.set(norm, { sumMs: 0, count: 0 });
        const acc = expDurations.get(norm);
        acc.sumMs += Number(rec.durationMs);
        acc.count += 1;
      } catch {
        // ignore
      }
    }
  }

  // Aggregate from latest test-summary.json
  const reportDurations = new Map();
  if (fs.existsSync(REPORT_SUMMARY_PATH)) {
    try {
      const report = JSON.parse(fs.readFileSync(REPORT_SUMMARY_PATH, 'utf8'));
      const entries = [
        ...(report.passedTests || []),
        ...(report.failures || []),
        ...(report.flakyTests || [])
      ];
      for (const e of entries) {
        if (!e.spec || !e.durationMs || e.durationMs <= 0) continue;
        const norm = String(e.spec).replace(/\\/g, '/').replace(/:\d+:\d+$/, '');
        if (!reportDurations.has(norm)) reportDurations.set(norm, { sumMs: 0, count: 0 });
        const acc = reportDurations.get(norm);
        acc.sumMs += Number(e.durationMs);
        acc.count += 1;
      }
    } catch {
      // ignore
    }
  }

  let measuredCount = 0;
  let estimatedCount = 0;

  for (const spec of allSpecs) {
    const meta = inspectSpecMetadata(spec);
    const existing = ledger.specs[spec];
    const fromReport = reportDurations.get(spec);
    const fromExp = expDurations.get(spec);

    if (fromReport && fromReport.sumMs > 0) {
      const avgMs = existing?.samples > 0
        ? Math.round((1 - EWMA_ALPHA) * existing.avgDurationMs + EWMA_ALPHA * fromReport.sumMs)
        : Math.round(fromReport.sumMs);
      ledger.specs[spec] = {
        avgDurationMs: avgMs,
        lastDurationMs: Math.round(fromReport.sumMs),
        testCount: meta.testCount,
        samples: Math.max(1, existing?.samples || 1),
        source: 'measured-report',
        updatedAt: new Date().toISOString()
      };
      measuredCount++;
    } else if (fromExp && fromExp.sumMs > 0) {
      // Estimate full spec duration from observed tests if partial
      const perTestAvg = fromExp.sumMs / Math.max(1, fromExp.count);
      const scaledMs = Math.round(perTestAvg * Math.max(meta.testCount, fromExp.count));
      ledger.specs[spec] = {
        avgDurationMs: existing?.samples > 0 ? existing.avgDurationMs : scaledMs,
        lastDurationMs: scaledMs,
        testCount: meta.testCount,
        samples: Math.max(1, existing?.samples || 1),
        source: 'measured-experience',
        updatedAt: new Date().toISOString()
      };
      measuredCount++;
    } else if (!existing) {
      const estMs = meta.testCount * DEFAULT_MS_PER_TEST;
      ledger.specs[spec] = {
        avgDurationMs: estMs,
        lastDurationMs: estMs,
        testCount: meta.testCount,
        samples: 0,
        source: 'estimated',
        updatedAt: new Date().toISOString()
      };
      estimatedCount++;
    } else {
      ledger.specs[spec].testCount = meta.testCount;
      if (existing.samples > 0) measuredCount++;
      else estimatedCount++;
    }
  }

  saveTimingsLedger(ledger, timingsPath);
  return {
    totalSpecs: allSpecs.length,
    measuredCount,
    estimatedCount,
    timingsPath
  };
}

/**
 * Filter specs by optional `--tag`, `--module`, or explicit `specsList`.
 */
function resolveTargetSpecs(options = {}) {
  let specs = Array.isArray(options.specsList) && options.specsList.length > 0
    ? options.specsList.map((s) => s.replace(/\\/g, '/'))
    : collectSpecFiles();

  if (options.module) {
    const mod = String(options.module).toLowerCase();
    specs = specs.filter((s) => inspectSpecMetadata(s).module.toLowerCase() === mod);
  }

  if (options.tag) {
    const targetTag = String(options.tag).startsWith('@') ? options.tag : `@${options.tag}`;
    specs = specs.filter((s) => inspectSpecMetadata(s).tags.includes(targetTag));
  }

  return specs;
}

/**
 * Greedy LPT (Longest Processing Time first) duration-balanced shard partitioner.
 */
function planShards({ shardCount = 4, specs = null, tag = null, module = null, timingsPath = TIMINGS_PATH } = {}) {
  const count = Math.max(1, Math.min(32, Number(shardCount) || 1));
  const ledger = loadTimingsLedger(timingsPath);
  const targetSpecs = resolveTargetSpecs({ specsList: specs, tag, module });

  const weighted = targetSpecs
    .map((spec) => {
      const meta = inspectSpecMetadata(spec);
      const rec = ledger.specs[spec];
      const durationMs = rec?.avgDurationMs || meta.testCount * DEFAULT_MS_PER_TEST;
      return {
        spec,
        module: meta.module,
        testCount: meta.testCount,
        durationMs,
        source: rec?.source || 'estimated'
      };
    })
    .sort((a, b) => b.durationMs - a.durationMs || a.spec.localeCompare(b.spec));

  const shards = Array.from({ length: count }, (_, idx) => ({
    shardIndex: idx + 1,
    totalShards: count,
    estimatedMs: 0,
    estimatedSec: 0,
    testCount: 0,
    specs: []
  }));

  for (const item of weighted) {
    // Pick shard with lowest current estimatedMs
    shards.sort((a, b) => a.estimatedMs - b.estimatedMs || a.shardIndex - b.shardIndex);
    const bucket = shards[0];
    bucket.specs.push(item.spec);
    bucket.estimatedMs += item.durationMs;
    bucket.testCount += item.testCount;
  }

  shards.sort((a, b) => a.shardIndex - b.shardIndex);
  for (const s of shards) {
    s.estimatedSec = Math.round((s.estimatedMs / 1000) * 10) / 10;
  }

  const totalMs = shards.reduce((sum, s) => sum + s.estimatedMs, 0);
  const avgMs = totalMs / count;
  const maxMs = Math.max(...shards.map((s) => s.estimatedMs), 0);
  const minMs = Math.min(...shards.map((s) => s.estimatedMs), 0);
  const balanceRatio = avgMs > 0 ? Math.round((maxMs / avgMs) * 1000) / 1000 : 1;

  return {
    shardCount: count,
    totalSpecs: weighted.length,
    totalTests: weighted.reduce((sum, w) => sum + w.testCount, 0),
    totalEstimatedSec: Math.round((totalMs / 1000) * 10) / 10,
    maxShardSec: Math.round((maxMs / 1000) * 10) / 10,
    minShardSec: Math.round((minMs / 1000) * 10) / 10,
    balanceRatio,
    filter: { tag: tag || null, module: module || null },
    shards
  };
}

function getArg(args, flag, fallback = null) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'plan';
  const asJson = args.includes('--json');

  if (cmd === 'sync') {
    const res = syncTimingsLedger();
    if (asJson) console.log(JSON.stringify(res, null, 2));
    else {
      console.log(
        `✅ Timing ledger synced (${path.relative(REPO_ROOT, res.timingsPath)}): ${res.totalSpecs} specs (${res.measuredCount} measured, ${res.estimatedCount} estimated)`
      );
    }
    return;
  }

  if (cmd === 'plan') {
    const shardCount = Number(getArg(args, '--shards', '4'));
    const tag = getArg(args, '--tag', null);
    const module = getArg(args, '--module', null);
    const plan = planShards({ shardCount, tag, module });

    if (asJson) {
      console.log(JSON.stringify(plan, null, 2));
    } else {
      console.log('\n⚖️  Phase 9.2 — Duration-Balanced Playwright Shard Plan (Greedy LPT)');
      console.log('='.repeat(78));
      console.log(
        `   Shards: ${plan.shardCount} | Specs: ${plan.totalSpecs} | Tests: ${plan.totalTests} | Est. Total: ${plan.totalEstimatedSec}s | Balance Ratio (max/avg): ${plan.balanceRatio}x`
      );
      console.log('-'.repeat(78));
      for (const s of plan.shards) {
        console.log(
          `   Shard ${s.shardIndex}/${s.totalShards} | ${String(s.specs.length).padStart(2)} specs | ${String(s.testCount).padStart(3)} tests | ~${s.estimatedSec}s`
        );
      }
      console.log('='.repeat(78));
    }
    return;
  }

  if (cmd === 'run') {
    const shardSpec = getArg(args, '--shard', '1/2');
    const [idxRaw, totalRaw] = shardSpec.split('/');
    const shardIndex = Number(idxRaw);
    const shardCount = Number(totalRaw);
    if (!shardIndex || !shardCount || shardIndex < 1 || shardIndex > shardCount) {
      console.error(`❌ Invalid --shard value "${shardSpec}". Expected format X/N (e.g. 1/4).`);
      process.exit(1);
    }
    const tag = getArg(args, '--tag', null);
    const module = getArg(args, '--module', null);
    const workers = getArg(args, '--workers', null);
    const dryRun = args.includes('--dry-run');

    const plan = planShards({ shardCount, tag, module });
    const bucket = plan.shards[shardIndex - 1];
    if (!bucket || bucket.specs.length === 0) {
      console.log(`ℹ️  Shard ${shardIndex}/${shardCount} has 0 specs assigned — skipping cleanly.`);
      return;
    }

    const pwArgs = ['playwright', 'test', ...bucket.specs];
    if (tag) pwArgs.push('--grep', tag.startsWith('@') ? tag : `@${tag}`);
    if (workers) pwArgs.push('--workers', String(workers));

    const env = {
      ...process.env,
      PW_BLOB_REPORT: 'true',
      PW_BLOB_DIR: process.env.PW_BLOB_DIR || 'blob-report',
      SHARD_INDEX: String(shardIndex),
      SHARD_TOTAL: String(shardCount)
    };

    if (dryRun) {
      const preview = {
        shard: `${shardIndex}/${shardCount}`,
        estimatedSec: bucket.estimatedSec,
        specCount: bucket.specs.length,
        specs: bucket.specs,
        command: `PW_BLOB_REPORT=true npx ${pwArgs.join(' ')}`
      };
      console.log(asJson ? JSON.stringify(preview, null, 2) : `🧪 [DRY-RUN] Shard ${preview.shard} (${preview.specCount} specs, ~${preview.estimatedSec}s):\n   ${preview.command}`);
      return;
    }

    console.log(
      `🚀 Executing Shard ${shardIndex}/${shardCount} (${bucket.specs.length} specs, ~${bucket.estimatedSec}s) with blob reporting...`
    );
    const proc = spawnSync('npx', pwArgs, { cwd: REPO_ROOT, env, stdio: 'inherit' });
    process.exit(proc.status ?? 1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  TIMINGS_PATH,
  DEFAULT_MS_PER_TEST,
  collectSpecFiles,
  inspectSpecMetadata,
  loadTimingsLedger,
  recordSpecDuration,
  syncTimingsLedger,
  planShards
};
