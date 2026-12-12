#!/usr/bin/env node
/**
 * Phase 9.3 — Extended Tagging Matrix Manager & Auditor (`scripts/sharding/tag-matrix.js`)
 *
 * Standardizes Playwright test tags across all domain specs:
 *   - `@smoke` / `@regression` / `@CTMQ-*` (existing baseline)
 *   - `@module:<domain>` (`auth`, `orders`, `long-term`, `temps`, `clients`, `users`, `admin`, `certifications`, `reports`, `common`)
 *   - `@critical` (core business-critical release-blocking paths)
 *
 * CLI usage:
 *   node scripts/sharding/tag-matrix.js audit [--json]
 *   node scripts/sharding/tag-matrix.js sync [--dry-run]
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../');
const TESTS_DIR = path.join(REPO_ROOT, 'tests');

const FOLDER_TO_MODULE_TAG = Object.freeze({
  auth: '@module:auth',
  orders: '@module:orders',
  'long-term-orders': '@module:long-term',
  temps: '@module:temps',
  clients: '@module:clients',
  users: '@module:users',
  admin: '@module:admin',
  certifications: '@module:certifications',
  reports: '@module:reports',
  common: '@module:common'
});

const CRITICAL_SPECS = new Set([
  'tests/auth/login.spec.ts',
  'tests/orders/ordersList.spec.ts',
  'tests/orders/ordersNewModal.spec.ts',
  'tests/long-term-orders/longTermNewModal.spec.ts',
  'tests/temps/addTemp.spec.ts',
  'tests/temps/tempDetail.spec.ts',
  'tests/clients/clientManagement.spec.ts',
  'tests/users/userManager.spec.ts',
  'tests/users/addUser.spec.ts',
  'tests/admin/adminNavigation.spec.ts'
]);

function collectSpecs(dir = TESTS_DIR, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'setup') continue;
      collectSpecs(abs, out);
    } else if (entry.isFile() && entry.name.endsWith('.spec.ts')) {
      out.push(path.relative(REPO_ROOT, abs).replace(/\\/g, '/'));
    }
  }
  return out.sort();
}

function getExpectedTagsForSpec(specRel) {
  const folder = specRel.split('/')[1] || 'common';
  const moduleTag = FOLDER_TO_MODULE_TAG[folder] || `@module:${folder}`;
  const expected = [moduleTag];
  if (CRITICAL_SPECS.has(specRel)) expected.push('@critical');
  return expected;
}

function auditTags() {
  const specs = collectSpecs();
  const byModule = {};
  const missingModuleTag = [];
  const missingCriticalTag = [];
  let smokeSpecs = 0;
  let regressionSpecs = 0;
  let criticalSpecs = 0;
  let moduleTaggedSpecs = 0;

  for (const specRel of specs) {
    const src = fs.readFileSync(path.join(REPO_ROOT, specRel), 'utf8');
    const tags = new Set(src.match(/@[A-Za-z0-9:_-]+/g) || []);
    const expected = getExpectedTagsForSpec(specRel);
    const modTag = expected[0];

    byModule[modTag] = (byModule[modTag] || 0) + 1;
    if (tags.has('@smoke')) smokeSpecs++;
    if (tags.has('@regression')) regressionSpecs++;
    if (tags.has('@critical')) criticalSpecs++;
    if (tags.has(modTag)) moduleTaggedSpecs++;
    else missingModuleTag.push({ spec: specRel, expectedTag: modTag });

    if (CRITICAL_SPECS.has(specRel) && !tags.has('@critical')) {
      missingCriticalTag.push(specRel);
    }
  }

  return {
    totalSpecs: specs.length,
    smokeSpecs,
    regressionSpecs,
    criticalSpecs,
    moduleTaggedSpecs,
    byModule,
    missingModuleTag,
    missingCriticalTag,
    compliant: missingModuleTag.length === 0 && missingCriticalTag.length === 0
  };
}

/**
 * Safely add missing `@module:<domain>` and `@critical` tags to each spec's top-level `test.describe`.
 */
function syncTags(dryRun = false) {
  const specs = collectSpecs();
  let updatedFiles = 0;

  for (const specRel of specs) {
    const abs = path.join(REPO_ROOT, specRel);
    let src = fs.readFileSync(abs, 'utf8');
    const existingTags = new Set(src.match(/@[A-Za-z0-9:_-]+/g) || []);
    const toAdd = getExpectedTagsForSpec(specRel).filter((t) => !existingTags.has(t));
    if (toAdd.length === 0) continue;

    // Case 1: test.describe('...', { tag: ['@regression', ...] }, () => {
    const arrayTagRe = /(test\.describe\s*\(\s*(['"`])[\s\S]*?\2\s*,\s*\{\s*tag\s*:\s*\[)([^\]]*)(\]\s*\})/;
    // Case 2: test.describe('...', { tag: '@regression' }, () => {
    const singleTagRe = /(test\.describe\s*\(\s*(['"`])[\s\S]*?\2\s*,\s*\{\s*tag\s*:\s*)(['"`])([^'"`]+)\3(\s*\})/;
    // Case 3: test.describe('...', () => {
    const noTagRe = /(test\.describe\s*\(\s*(['"`])[\s\S]*?\2\s*)(,\s*(?:async\s*)?\(\s*\)\s*=>)/;

    let updated = src;
    const formattedAdditions = toAdd.map((t) => `'${t}'`).join(', ');

    if (arrayTagRe.test(src)) {
      updated = src.replace(arrayTagRe, (_m, prefix, _q, inner, suffix) => {
        const trimmed = inner.trim();
        const sep = trimmed.length > 0 && !trimmed.endsWith(',') ? ', ' : trimmed.length > 0 ? ' ' : '';
        return `${prefix}${trimmed}${sep}${formattedAdditions}${suffix}`;
      });
    } else if (singleTagRe.test(src)) {
      updated = src.replace(singleTagRe, (_m, prefix, _q, _tq, existing, suffix) => {
        return `${prefix}['${existing}', ${formattedAdditions}]${suffix}`;
      });
    } else if (noTagRe.test(src)) {
      updated = src.replace(noTagRe, (_m, prefix, _q, suffix) => {
        return `${prefix}, { tag: [${formattedAdditions}] }${suffix}`;
      });
    }

    if (updated !== src) {
      if (!dryRun) {
        fs.writeFileSync(abs, updated, 'utf8');
      }
      updatedFiles++;
    }
  }

  return { updatedFiles, dryRun };
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'audit';
  const asJson = args.includes('--json');
  const dryRun = args.includes('--dry-run');

  if (cmd === 'sync') {
    const res = syncTags(dryRun);
    const audit = auditTags();
    if (asJson) console.log(JSON.stringify({ sync: res, audit }, null, 2));
    else {
      console.log(
        `✅ Tag Matrix Sync (${dryRun ? 'DRY-RUN' : 'APPLIED'}): updated ${res.updatedFiles} spec(s) | Module-tagged: ${audit.moduleTaggedSpecs}/${audit.totalSpecs} | @critical: ${audit.criticalSpecs}`
      );
    }
    return;
  }

  const audit = auditTags();
  if (asJson) {
    console.log(JSON.stringify(audit, null, 2));
  } else {
    console.log('\n🏷️  Phase 9.3 — Extended Tagging Matrix Audit');
    console.log(
      `   Specs: ${audit.totalSpecs} | @smoke: ${audit.smokeSpecs} | @regression: ${audit.regressionSpecs} | @critical: ${audit.criticalSpecs} | @module:*: ${audit.moduleTaggedSpecs}/${audit.totalSpecs}`
    );
    console.log(`   Compliant: ${audit.compliant ? 'YES ✅' : 'NO ❌'}`);
  }
  if (!audit.compliant) process.exit(1);
}

if (require.main === module) {
  main();
}

module.exports = {
  FOLDER_TO_MODULE_TAG,
  CRITICAL_SPECS,
  auditTags,
  syncTags
};
