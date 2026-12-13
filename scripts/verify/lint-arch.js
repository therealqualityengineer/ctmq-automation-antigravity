/**
 * Phase 7.3 — Mechanical Architecture & Rule 0 Quality Gate (`lint-arch.js`)
 *
 * Enforces `GEMINI.md` architectural and safety invariants mechanically:
 *   1. Rule 0 — Strictly Read-Only DB Policy:
 *      - `utils/dbClient.ts` must preserve `assertReadOnlySql` + `BEGIN TRANSACTION READ ONLY`.
 *      - No other file in `tests/`, `pages/`, `fixtures/`, `utils/`, `test-data/`, `scripts/` may import `pg`.
 *      - No `queryDb`/`queryOne` invocation may contain SQL write/DDL/locking verbs.
 *   2. Domain-Organized Specs: zero flat `*.spec.ts` files in `tests/` root.
 *   3. Custom Fixtures: all `tests/<module>/*.spec.ts` must import from `fixtures/customFixtures`, never `@playwright/test`.
 *   4. Page Object Inheritance: all `pages/*Page.ts` (except `BasePage.ts`) must extend `BasePage` or a `Base*Page`.
 *   5. No `test.only` / `test.describe.only` committed in `tests/`.
 *   6. Staging-Only Target: zero hardcoded `localhost` / `127.0.0.1` URLs in `tests/` or `pages/`.
 *   7. Hard Sleep Guard: fails on `waitForTimeout(>2000ms)`; reports short debounce waits as advisories.
 *
 * Usage:
 *   node scripts/verify/lint-arch.js [--json]
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../');

const WRITE_SQL_RE = /\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|TRUNCATE\s+|DROP\s+(?:TABLE|DATABASE|INDEX|SCHEMA|VIEW)|ALTER\s+TABLE|CREATE\s+(?:TABLE|INDEX|VIEW|DATABASE)|GRANT\s+|REVOKE\s+|VACUUM\b|FOR\s+UPDATE\b|FOR\s+SHARE\b)/i;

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

function walkFiles(dir, extFilter, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walkFiles(abs, extFilter, out);
    } else if (entry.isFile() && extFilter.test(entry.name)) {
      out.push(abs);
    }
  }
  return out;
}

function rel(rootDir, absPath) {
  return path.relative(rootDir, absPath).replace(/\\/g, '/');
}

function checkReadOnlyDbRule(rootDir, errors) {
  const dbClientPath = path.join(rootDir, 'utils', 'dbClient.ts');
  if (!fs.existsSync(dbClientPath)) {
    errors.push({ rule: 'RULE_0_READONLY_DB', file: 'utils/dbClient.ts', message: 'Missing utils/dbClient.ts read-only database client.' });
  } else {
    const src = fs.readFileSync(dbClientPath, 'utf-8');
    if (!src.includes('assertReadOnlySql')) {
      errors.push({ rule: 'RULE_0_READONLY_DB', file: 'utils/dbClient.ts', message: 'utils/dbClient.ts missing assertReadOnlySql guard!' });
    }
    if (!src.includes('BEGIN TRANSACTION READ ONLY')) {
      errors.push({ rule: 'RULE_0_READONLY_DB', file: 'utils/dbClient.ts', message: 'utils/dbClient.ts missing PostgreSQL BEGIN TRANSACTION READ ONLY guard!' });
    }
  }

  const dirsToCheck = ['tests', 'pages', 'fixtures', 'test-data', 'utils', 'api', 'scripts'];
  const pgImportRe = /(?:from\s+['"]pg['"]|require\s*\(\s*['"]pg['"]\s*\))/;
  const dbQueryCallRe = /\b(?:queryDb|queryOne)\s*(?:<[^>]*>)?\s*\(\s*([`'"])([\s\S]*?)\1/g;

  for (const dir of dirsToCheck) {
    const files = walkFiles(path.join(rootDir, dir), /\.(ts|js|mjs|cjs)$/);
    for (const f of files) {
      const r = rel(rootDir, f);
      if (r === 'utils/dbClient.ts' || r === 'scripts/verify/lint-arch.js' || r === 'scripts/verify/verify-phase7.js') continue;
      const content = fs.readFileSync(f, 'utf-8');

      if (pgImportRe.test(content)) {
        // `scripts/staging-wakeup.js` is the sole permitted CLI wake-up probe and must enforce READ ONLY + zero write SQL
        if (r === 'scripts/staging-wakeup.js') {
          if (!content.includes('BEGIN TRANSACTION READ ONLY') || WRITE_SQL_RE.test(content)) {
            errors.push({
              rule: 'RULE_0_READONLY_DB',
              file: r,
              message: 'scripts/staging-wakeup.js must enforce BEGIN TRANSACTION READ ONLY with zero mutating SQL.'
            });
          }
        } else {
          errors.push({
            rule: 'RULE_0_READONLY_DB',
            file: r,
            message: 'Direct `pg` import forbidden outside `utils/dbClient.ts` (Rule 0 strictly read-only DB policy).'
          });
        }
      }

      dbQueryCallRe.lastIndex = 0;
      let m;
      while ((m = dbQueryCallRe.exec(content)) !== null) {
        const sql = m[2];
        if (WRITE_SQL_RE.test(sql)) {
          errors.push({
            rule: 'RULE_0_READONLY_DB',
            file: r,
            message: `Forbidden mutating/DDL/locking SQL detected in queryDb/queryOne call: "${sql.slice(0, 80).replace(/\s+/g, ' ')}"`
          });
        }
      }
    }
  }
}

function checkTestSpecs(rootDir, errors, warnings, stats) {
  const testsDir = path.join(rootDir, 'tests');
  if (!fs.existsSync(testsDir)) return;

  // 1. Flat spec files in tests/ root are forbidden
  for (const entry of fs.readdirSync(testsDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.spec.ts')) {
      errors.push({
        rule: 'DOMAIN_TEST_FOLDERS',
        file: `tests/${entry.name}`,
        message: 'Spec file placed flat in `tests/` root — move into `tests/<module>/`.'
      });
    }
  }

  const specs = walkFiles(testsDir, /\.spec\.ts$/);
  stats.specsChecked = specs.length;

  for (const abs of specs) {
    const r = rel(rootDir, abs);
    const content = fs.readFileSync(abs, 'utf-8');
    const lines = content.split(/\r?\n/);

    // 2. Must use customFixtures, never direct @playwright/test for test()
    if (/import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*['"]@playwright\/test['"]/.test(content)) {
      errors.push({
        rule: 'CUSTOM_FIXTURES',
        file: r,
        message: 'Imports `test` directly from `@playwright/test` instead of `../../fixtures/customFixtures`.'
      });
    }
    if (!/fixtures\/customFixtures/.test(content)) {
      errors.push({
        rule: 'CUSTOM_FIXTURES',
        file: r,
        message: 'Spec does not import `fixtures/customFixtures`.'
      });
    }

    // 2b. Phase 9.3 Tag Matrix compliance: domain specs must include their @module:<domain> tag
    const relParts = r.split('/');
    if (relParts.length >= 3 && relParts[0] === 'tests' && relParts[1] !== 'setup') {
      const expectedModuleTag = FOLDER_TO_MODULE_TAG[relParts[1]] || `@module:${relParts[1]}`;
      if (!content.includes(expectedModuleTag)) {
        errors.push({
          rule: 'MODULE_TAG_REQUIRED',
          file: r,
          message: `Spec is missing required Phase 9.3 module tag \`${expectedModuleTag}\` (run \`npm run tags:sync\`).`
        });
      }
    }

    // 3. No test.only / test.describe.only
    lines.forEach((line, idx) => {
      if (/^\s*\/\//.test(line)) return;
      if (/\btest(?:\.describe)?\.only\s*\(/.test(line)) {
        errors.push({
          rule: 'NO_TEST_ONLY',
          file: `${r}:${idx + 1}`,
          message: 'Focused `.only()` test left in spec file.'
        });
      }
      if (/https?:\/\/(?:localhost|127\.0\.0\.1)\b/i.test(line)) {
        errors.push({
          rule: 'STAGING_ONLY_TARGET',
          file: `${r}:${idx + 1}`,
          message: 'Hardcoded localhost/127.0.0.1 URL forbidden in Playwright specs (Render staging only).'
        });
      }
      const sleepMatch = /waitForTimeout\s*\(\s*(\d+)\s*\)/.exec(line);
      if (sleepMatch) {
        const ms = parseInt(sleepMatch[1], 10);
        if (ms > 2000) {
          errors.push({
            rule: 'NO_LONG_HARD_SLEEP',
            file: `${r}:${idx + 1}`,
            message: `Long arbitrary sleep waitForTimeout(${ms}) > 2000ms — use web-first assertions instead.`
          });
        } else {
          warnings.push({
            rule: 'SHORT_WAIT_ADVISORY',
            file: `${r}:${idx + 1}`,
            message: `Short waitForTimeout(${ms}) present (prefer web-first waits for new code).`
          });
        }
      }
    });
  }
}

function checkPageObjects(rootDir, errors, warnings, stats) {
  const pagesDir = path.join(rootDir, 'pages');
  if (!fs.existsSync(pagesDir)) return;

  const pageFiles = walkFiles(pagesDir, /\.ts$/);
  stats.pagesChecked = pageFiles.length;

  for (const abs of pageFiles) {
    const r = rel(rootDir, abs);
    const base = path.basename(abs);
    const content = fs.readFileSync(abs, 'utf-8');
    const lines = content.split(/\r?\n/);

    if (base !== 'BasePage.ts' && base.endsWith('Page.ts')) {
      if (!/export\s+(?:abstract\s+)?class\s+\w+\s+extends\s+Base\w*Page\b/.test(content)) {
        errors.push({
          rule: 'POM_INHERITANCE',
          file: r,
          message: `Page Object ${base} must extend BasePage (or a Base*Page subclass).`
        });
      }
    }

    lines.forEach((line, idx) => {
      if (/^\s*\/\//.test(line)) return;
      if (/https?:\/\/(?:localhost|127\.0\.0\.1)\b/i.test(line)) {
        errors.push({
          rule: 'STAGING_ONLY_TARGET',
          file: `${r}:${idx + 1}`,
          message: 'Hardcoded localhost/127.0.0.1 URL forbidden in Page Objects (Render staging only).'
        });
      }
      const sleepMatch = /waitForTimeout\s*\(\s*(\d+)\s*\)/.exec(line);
      if (sleepMatch) {
        const ms = parseInt(sleepMatch[1], 10);
        if (ms > 2000) {
          errors.push({
            rule: 'NO_LONG_HARD_SLEEP',
            file: `${r}:${idx + 1}`,
            message: `Long arbitrary sleep waitForTimeout(${ms}) > 2000ms in Page Object.`
          });
        } else {
          warnings.push({
            rule: 'SHORT_WAIT_ADVISORY',
            file: `${r}:${idx + 1}`,
            message: `Short waitForTimeout(${ms}) present in Page Object.`
          });
        }
      }
    });
  }
}

function runArchLint(options = {}) {
  const start = Date.now();
  const rootDir = options.rootDir || REPO_ROOT;
  const errors = [];
  const warnings = [];
  const stats = { specsChecked: 0, pagesChecked: 0 };

  checkReadOnlyDbRule(rootDir, errors);
  checkTestSpecs(rootDir, errors, warnings, stats);
  checkPageObjects(rootDir, errors, warnings, stats);

  return {
    validator: 'lint-arch',
    passed: errors.length === 0,
    specsChecked: stats.specsChecked,
    pagesChecked: stats.pagesChecked,
    errorCount: errors.length,
    warningCount: warnings.length,
    errors,
    warnings,
    elapsedMs: Date.now() - start
  };
}

function main() {
  const json = process.argv.includes('--json');
  const result = runArchLint();

  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `\n🏛️  Architecture & Rule 0 Linter — ${result.specsChecked} specs + ${result.pagesChecked} pages checked in ${result.elapsedMs}ms`
    );
    if (result.passed) {
      console.log(
        `   ✅ PASS — All GEMINI.md architecture & Rule 0 read-only DB guardrails satisfied ` +
        `(${result.warningCount} short-wait advisories).`
      );
    } else {
      console.error(`   ❌ FAIL — Found ${result.errorCount} architecture/safety violation(s):`);
      for (const e of result.errors) {
        console.error(`      • [${e.rule}] ${e.file} — ${e.message}`);
      }
    }
  }

  if (!result.passed) process.exit(1);
}

if (require.main === module) {
  main();
}

module.exports = { runArchLint };
