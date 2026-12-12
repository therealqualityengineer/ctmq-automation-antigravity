#!/usr/bin/env node
/**
 * Phase 10 — Smart CI Test Selector & Shard Plan Generator (`scripts/ci/select-tests.js`)
 *
 * Translates Jenkins / CI run parameters into a deterministic, duration-balanced
 * shard execution plan (`.ci-shard-plan.json`):
 *   - `PR Impact (RAG Git-Diff + @smoke)` — resolves impacted specs via Knowledge Graph
 *     (`affected-specs.js --git-diff`) + unions with `@critical`/`@smoke` safety net
 *   - `By Tag` — slices by `@smoke`, `@critical`, `@regression`, `@module:*`, etc.
 *   - `By Spec / Folder` — expands explicit files or folders under `tests/`
 *   - `By Test Name / Ticket (Grep)` — applies Playwright `--grep` filter
 *   - `Nightly Full Regression` / `All Tests` — schedules all 40 specs balanced via LPT
 *
 * CLI usage:
 *   node scripts/ci/select-tests.js --mode "PR Impact (RAG Git-Diff + @smoke)" --shards 2 --base origin/main --out .ci-shard-plan.json [--json]
 */

const fs = require('fs');
const path = require('path');
const { findAffectedSpecs, getGitDiffFiles } = require('../context-engine/affected-specs');
const { collectSpecFiles, inspectSpecMetadata, planShards } = require('../sharding/shard-planner');

const REPO_ROOT = path.resolve(__dirname, '../../');
const DEFAULT_OUT_FILE = path.join(REPO_ROOT, '.ci-shard-plan.json');

function getArg(args, flag, fallback = '') {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] !== undefined ? args[idx + 1] : fallback;
}

function normalizeSpecsInput(rawSpecPath) {
  if (!rawSpecPath || !rawSpecPath.trim()) return [];
  const tokens = rawSpecPath.trim().split(/\s+/).filter(Boolean);
  const resolved = new Set();

  for (const tok of tokens) {
    const abs = path.resolve(REPO_ROOT, tok);
    if (!fs.existsSync(abs)) {
      resolved.add(tok.replace(/\\/g, '/'));
      continue;
    }
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      for (const spec of collectSpecFiles(abs)) {
        resolved.add(spec);
      }
    } else if (stat.isFile()) {
      resolved.add(path.relative(REPO_ROOT, abs).replace(/\\/g, '/'));
    }
  }
  return Array.from(resolved).sort();
}

function buildCombinedGrep(tag, filter) {
  const hasTag = tag && tag !== 'NONE';
  const hasFilter = Boolean(filter && filter.trim());
  if (hasTag && hasFilter) return `(?=.*${tag})(?=.*(${filter.trim()}))`;
  if (hasTag) return tag;
  if (hasFilter) return filter.trim();
  return null;
}

function selectTestsForCI({
  mode = 'By Tag',
  tag = 'NONE',
  specPath = '',
  testFilter = '',
  shards = 1,
  baseRef = 'origin/main',
  changedFilesOverride = null
} = {}) {
  const shardCount = Math.max(1, Math.min(16, Number(shards) || 1));
  const normalizedMode = String(mode || 'By Tag').trim();
  const cleanTag = String(tag || 'NONE').trim();
  const cleanSpecPath = String(specPath || '').trim();
  const cleanFilter = String(testFilter || '').trim();

  let selectedSpecs = [];
  let grep = null;
  let selectionReason = '';
  let impactSummary = null;

  if (normalizedMode.toLowerCase().startsWith('pr impact')) {
    const changedFiles = Array.isArray(changedFilesOverride)
      ? changedFilesOverride
      : getGitDiffFiles(baseRef);
    const affected = findAffectedSpecs({ files: changedFiles });
    const allSpecs = collectSpecFiles();
    const smokeSpecs = allSpecs.filter((s) => inspectSpecMetadata(s).tags.includes('@smoke'));
    const criticalSpecs = allSpecs.filter((s) => inspectSpecMetadata(s).tags.includes('@critical'));

    if (affected.allSpecs.length > 0) {
      // Impacted specs + @critical core guardrails
      selectedSpecs = Array.from(new Set([...affected.allSpecs, ...criticalSpecs])).sort();
      selectionReason = `PR Impact: ${affected.allSpecs.length} graph-impacted spec(s) + ${criticalSpecs.length} @critical guardrail spec(s)`;
    } else {
      // No code-graph impact detected (e.g. docs/config change) -> run @critical + @smoke baseline
      selectedSpecs = Array.from(new Set([...criticalSpecs, ...smokeSpecs])).sort();
      grep = '@smoke|@critical';
      selectionReason = `PR Impact fallback: 0 graph-impacted specs from diff -> running @smoke/@critical safety net (${selectedSpecs.length} specs)`;
    }

    impactSummary = {
      baseRef,
      changedFilesCount: changedFiles.length,
      directSpecsCount: affected.directSpecs.length,
      transitiveSpecsCount: affected.transitiveSpecs.length,
      impactedPages: affected.impactedPages,
      relatedGotchasCount: affected.relatedGotchas.length
    };
  } else if (normalizedMode === 'By Tag') {
    if (cleanTag === 'NONE' && !cleanFilter) {
      throw new Error(
        "RUN_MODE is 'By Tag', but TAG is NONE and TEST_FILTER is empty. Select a TAG or enter TEST_FILTER."
      );
    }
    const allSpecs = collectSpecFiles();
    selectedSpecs =
      cleanTag !== 'NONE'
        ? allSpecs.filter((s) => inspectSpecMetadata(s).tags.includes(cleanTag))
        : allSpecs;
    grep = buildCombinedGrep(cleanTag, cleanFilter);
    selectionReason = `Tag filter (${grep}) matched ${selectedSpecs.length} spec(s)`;
  } else if (normalizedMode === 'By Spec / Folder') {
    if (!cleanSpecPath) {
      throw new Error(
        "RUN_MODE is 'By Spec / Folder', please provide SPEC_PATH (e.g. tests/auth/login.spec.ts or tests/temps/)."
      );
    }
    selectedSpecs = normalizeSpecsInput(cleanSpecPath);
    grep = buildCombinedGrep(cleanTag, cleanFilter);
    selectionReason = `Explicit path(s): ${selectedSpecs.length} spec(s)${grep ? ` with grep ${grep}` : ''}`;
  } else if (normalizedMode === 'By Test Name / Ticket (Grep)') {
    if (!cleanFilter) {
      throw new Error(
        "RUN_MODE is 'By Test Name / Ticket (Grep)', please provide TEST_FILTER (e.g. TC-02 or @CTMQ-90)."
      );
    }
    selectedSpecs = cleanSpecPath ? normalizeSpecsInput(cleanSpecPath) : collectSpecFiles();
    grep = cleanFilter;
    selectionReason = `Grep filter "${grep}" across ${selectedSpecs.length} spec(s)`;
  } else if (normalizedMode === 'Nightly Full Regression' || normalizedMode === 'All Tests') {
    selectedSpecs = collectSpecFiles();
    grep = normalizedMode === 'Nightly Full Regression' && cleanTag !== 'NONE' ? cleanTag : null;
    selectionReason = `${normalizedMode}: all ${selectedSpecs.length} specs scheduled`;
  } else {
    throw new Error(`Unknown RUN_MODE: "${normalizedMode}"`);
  }

  const effectiveShards = Math.min(shardCount, Math.max(1, selectedSpecs.length));
  const shardPlan = planShards({ shardCount: effectiveShards, specs: selectedSpecs });

  return {
    generatedAt: new Date().toISOString(),
    mode: normalizedMode,
    tag: cleanTag,
    specPath: cleanSpecPath,
    testFilter: cleanFilter,
    grep,
    requestedShards: shardCount,
    effectiveShards,
    selectionReason,
    impactSummary,
    totalSpecs: shardPlan.totalSpecs,
    totalTests: shardPlan.totalTests,
    totalEstimatedSec: shardPlan.totalEstimatedSec,
    balanceRatio: shardPlan.balanceRatio,
    shards: shardPlan.shards
  };
}

function main() {
  const args = process.argv.slice(2);
  const mode = getArg(args, '--mode', process.env.RUN_MODE || 'By Tag');
  const tag = getArg(args, '--tag', process.env.TAG || 'NONE');
  const specPath = getArg(args, '--spec', process.env.SPEC_PATH || '');
  const testFilter = getArg(args, '--filter', process.env.TEST_FILTER || '');
  const shards = Number(getArg(args, '--shards', process.env.SHARDS || '1'));
  const baseRef = getArg(args, '--base', process.env.BASE_BRANCH || 'origin/main');
  const outPath = getArg(args, '--out', DEFAULT_OUT_FILE);
  const noWrite = args.includes('--no-write');
  const asJson = args.includes('--json');

  const plan = selectTestsForCI({
    mode,
    tag,
    specPath,
    testFilter,
    shards,
    baseRef
  });

  if (!noWrite) {
    const absOut = path.resolve(REPO_ROOT, outPath);
    fs.writeFileSync(absOut, JSON.stringify(plan, null, 2) + '\n', 'utf8');
  }

  if (asJson) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }

  console.log('\n🎯 Phase 10 — Smart CI Test Selection & Shard Plan');
  console.log('='.repeat(78));
  console.log(`   Mode      : ${plan.mode}`);
  console.log(`   Selection : ${plan.selectionReason}`);
  console.log(
    `   Shards    : ${plan.effectiveShards} (requested ${plan.requestedShards}) | Specs: ${plan.totalSpecs} | Est: ${plan.totalEstimatedSec}s | Balance: ${plan.balanceRatio}x`
  );
  if (plan.grep) console.log(`   Grep      : ${plan.grep}`);
  if (plan.impactSummary) {
    console.log(
      `   PR Impact : ${plan.impactSummary.changedFilesCount} changed file(s) -> ${plan.impactSummary.directSpecsCount} direct, ${plan.impactSummary.transitiveSpecsCount} transitive spec(s)`
    );
  }
  for (const s of plan.shards) {
    console.log(
      `   • Shard ${s.shardIndex}/${s.totalShards}: ${s.specs.length} spec(s), ~${s.estimatedSec}s`
    );
  }
  if (!noWrite) {
    console.log(`   Saved Plan: ${path.relative(REPO_ROOT, path.resolve(REPO_ROOT, outPath))}`);
  }
  console.log('='.repeat(78));
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`❌ Smart CI Test Selection failed: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  selectTestsForCI,
  normalizeSpecsInput,
  buildCombinedGrep
};
