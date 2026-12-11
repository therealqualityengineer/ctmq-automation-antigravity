/**
 * Phase 7.3 — Mechanical Fail-Closed Secret Scanner (`secret-scan.js`)
 *
 * Scans tracked/workspace source files, docs, test-plans, agent rules, and `.context/`
 * generated corpora using `REGEX_RULES` + live `.env` sensitive literal matching from
 * `scripts/verify/redact.js`. Fails closed (exit 1) when any unredacted credential,
 * token, private key, DB URL with password, or live `.env` secret is detected.
 *
 * Usage:
 *   node scripts/verify/secret-scan.js [--strict] [--json]
 */

const fs = require('fs');
const path = require('path');
const { redactSecrets, createRedactionStats } = require('./redact');

const REPO_ROOT = path.resolve(__dirname, '../../');

const EXCLUDED_DIRS = new Set([
  '.git',
  'node_modules',
  'reports',
  'test-results',
  'playwright-report',
  'playwright',
  'scratch',
  '.model-cache',
  'telemetry'
]);

const EXCLUDED_FILES = new Set([
  '.env',
  '.auth_cookies.json',
  'package-lock.json',
  // Synthetic test fixtures / regex definitions for secret redaction itself
  'scripts/verify/redact.js',
  'scripts/verify/secret-scan.js',
  'scripts/context-engine/verify-corpora.js',
  'scripts/verify/verify-phase7.js'
]);

const SCANNABLE_EXTS = new Set(['.ts', '.js', '.mjs', '.cjs', '.json', '.md', '.yml', '.yaml', '.env', '.sh', '']);

function shouldScanFile(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  if (EXCLUDED_FILES.has(norm)) return false;
  if (norm === 'Jenkinsfile') return true;
  const ext = path.extname(norm).toLowerCase();
  if (!SCANNABLE_EXTS.has(ext)) return false;
  // Skip large binary or generated vector sidecars (`.i8` binary files)
  if (norm.endsWith('.i8')) return false;
  return true;
}

function collectFiles(dir, baseRel = '', out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = baseRel ? `${baseRel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      collectFiles(abs, rel, out);
    } else if (entry.isFile() && shouldScanFile(rel)) {
      out.push({ abs, rel });
    }
  }
  return out;
}

function scanTextForSecrets(text, relPath) {
  const findings = [];
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const stats = createRedactionStats();
    redactSecrets(line, stats);
    if (stats.totalRedactions > 0) {
      findings.push({
        file: relPath,
        line: i + 1,
        rules: Object.keys(stats.byRule),
        count: stats.totalRedactions
      });
    }
  }

  // Multi-line check for PEM private key blocks
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/.test(text)) {
    const already = findings.some(f => f.rules.includes('private_key_block'));
    if (!already) {
      findings.push({
        file: relPath,
        line: 1,
        rules: ['private_key_block'],
        count: 1
      });
    }
  }

  return findings;
}

function runSecretScan(options = {}) {
  const start = Date.now();
  const rootDir = options.rootDir || REPO_ROOT;
  const strict = Boolean(options.strict);
  const files = options.files
    ? options.files.map(f => ({ abs: path.resolve(rootDir, f), rel: f }))
    : collectFiles(rootDir);

  const findings = [];
  let scannedFiles = 0;

  for (const f of files) {
    if (!fs.existsSync(f.abs)) continue;
    const stat = fs.statSync(f.abs);
    if (stat.size > 5 * 1024 * 1024) continue; // skip >5MB blobs
    const content = fs.readFileSync(f.abs, 'utf-8');
    scannedFiles++;
    const fileFindings = scanTextForSecrets(content, f.rel);
    findings.push(...fileFindings);
  }

  return {
    validator: 'secret-scan',
    strict,
    passed: findings.length === 0,
    scannedFiles,
    findingCount: findings.length,
    findings,
    elapsedMs: Date.now() - start
  };
}

function main() {
  const argv = process.argv.slice(2);
  const strict = argv.includes('--strict');
  const json = argv.includes('--json');
  const result = runSecretScan({ strict });

  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`\n🔐 Secret Scanner (${strict ? 'STRICT' : 'STANDARD'}) — ${result.scannedFiles} files scanned in ${result.elapsedMs}ms`);
    if (result.passed) {
      console.log('   ✅ PASS — Zero unredacted secrets or live `.env` credentials detected.');
    } else {
      console.error(`   ❌ FAIL — Detected ${result.findingCount} potential secret leak(s):`);
      for (const f of result.findings.slice(0, 25)) {
        console.error(`      • ${f.file}:${f.line} [${f.rules.join(', ')}]`);
      }
    }
  }

  if (!result.passed) process.exit(1);
}

if (require.main === module) {
  main();
}

module.exports = { runSecretScan, scanTextForSecrets };
