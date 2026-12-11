/**
 * Index-Time Secret Redactor (Phase 5.2)
 *
 * Sanitizes all text across Corpus 1 (Jira + Test Plans), Corpus 2 (Domain & Gotcha Docs),
 * and Corpus 3 (TypeScript Code) BEFORE anything is persisted to `.context/` JSON,
 * BM25 indexes, or local vector stores.
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../');

// Keys in `.env` whose live values should never appear verbatim in `.context/` artifacts
const SENSITIVE_ENV_KEYS = new Set([
  'Staffing_PASSWORD',
  'DATABASE_URL',
  'RENDER_DEPLOY_HOOK_URL',
  'JIRA_API_TOKEN',
  'ATLASSIAN_API_TOKEN',
  'GITHUB_TOKEN',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY'
]);

const REGEX_RULES = [
  {
    name: 'database_url',
    // postgresql://user:pass@host/db or mongodb+srv://user:pass@host
    regex: /\b((?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?):\/\/)([^:\s'"`<>]+):([^@\s'"`<>]+)@/gi,
    replace: '$1[REDACTED_USER]:[REDACTED_PASS]@'
  },
  {
    name: 'render_deploy_hook',
    regex: /(https?:\/\/api\.render\.com\/deploy\/srv-[A-Za-z0-9_-]+)\?key=[A-Za-z0-9_-]+/gi,
    replace: '$1?key=[REDACTED]'
  },
  {
    name: 'bearer_token',
    regex: /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/g,
    replace: '$1[REDACTED_TOKEN]'
  },
  {
    name: 'atlassian_api_token',
    regex: /\bATATT3x[A-Za-z0-9_\-=]{20,}\b/g,
    replace: '[REDACTED_ATLASSIAN_TOKEN]'
  },
  {
    name: 'github_token',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
    replace: '[REDACTED_GITHUB_TOKEN]'
  },
  {
    name: 'aws_access_key',
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    replace: '[REDACTED_AWS_KEY]'
  },
  {
    name: 'private_key_block',
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replace: '[REDACTED_PRIVATE_KEY]'
  },
  {
    name: 'inline_slash_credentials',
    // Catches docs patterns like: (`qaengineer` / `Secret@123`) or (qaengineer / Secret@123)
    // Requires whitespace around `/` so file paths like `(test-plans/CTMQ-3.md)` never false-match,
    // and skips generic placeholders like `password`, `<...>`, `$VAR`, or `[REDACTED...]`.
    regex: /(\bcredentials?\s*\(\s*`?[A-Za-z0-9._-]+`?\s+\/\s+`?)(?!(?:(?:password|pass)(?:[`)\s\\]|$)|\[REDACTED|<|\$))([^`\s)\\]+)(`?\s*\))/gi,
    replace: '$1[REDACTED_PASSWORD]$3'
  },
  {
    name: 'env_secret_assignment',
    // Catches literal assignments like PASSWORD=foo or API_TOKEN="bar" (skips placeholder <...> or process.env)
    regex: /\b([A-Z0-9_]*(?:PASSWORD|PASSWD|API_TOKEN|API_KEY|SECRET_KEY|ACCESS_TOKEN|PRIVATE_KEY|DEPLOY_HOOK_URL)\s*=\s*['"]?)(?!\[REDACTED|<|process\.env|\$\{|your_)([^\s'"`,;]{6,})(['"]?)/g,
    replace: '$1[REDACTED]$3'
  }
];

let cachedEnvLiterals = null;

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Loads live sensitive literal values from local `.env` (if present) so real local
 * staging credentials are guaranteed to be scrubbed if they ever appear in docs/code.
 */
function loadSensitiveEnvLiterals() {
  if (cachedEnvLiterals !== null) return cachedEnvLiterals;
  const literals = [];
  const envPath = path.join(REPO_ROOT, '.env');

  if (fs.existsSync(envPath)) {
    try {
      const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (SENSITIVE_ENV_KEYS.has(key) && val.length >= 6) {
          literals.push({ key, regex: new RegExp(escapeRegex(val), 'g') });
        }
      }
    } catch {
      // Non-fatal: rely on pattern rules if .env cannot be read
    }
  }

  cachedEnvLiterals = literals;
  return literals;
}

function createRedactionStats() {
  return { totalRedactions: 0, byRule: Object.create(null) };
}

/**
 * Redacts secrets from a single string and updates optional stats accumulator.
 */
function redactSecrets(text, stats = null) {
  if (typeof text !== 'string' || text.length === 0) return text;

  let out = text;

  for (const rule of REGEX_RULES) {
    rule.regex.lastIndex = 0;
    let count = 0;
    out = out.replace(rule.regex, (...args) => {
      count++;
      // Apply replacement template manually so we can count exact hits
      const fullMatch = args[0];
      const groups = args.slice(1, -2);
      return rule.replace.replace(/\$(\d+)/g, (_, n) => groups[Number(n) - 1] ?? fullMatch);
    });
    if (count > 0 && stats) {
      stats.totalRedactions += count;
      stats.byRule[rule.name] = (stats.byRule[rule.name] || 0) + count;
    }
  }

  // Exact scrub of live `.env` sensitive literals
  const envLiterals = loadSensitiveEnvLiterals();
  for (const { key, regex } of envLiterals) {
    regex.lastIndex = 0;
    let count = 0;
    out = out.replace(regex, () => {
      count++;
      return `[REDACTED_${key}]`;
    });
    if (count > 0 && stats) {
      stats.totalRedactions += count;
      const ruleName = `env_literal:${key}`;
      stats.byRule[ruleName] = (stats.byRule[ruleName] || 0) + count;
    }
  }

  return out;
}

/**
 * Recursively redacts all string values in a chunk or plain object (in-place-safe clone).
 */
function redactObject(value, stats = null) {
  if (typeof value === 'string') return redactSecrets(value, stats);
  if (Array.isArray(value)) return value.map(item => redactObject(item, stats));
  if (value && typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      clean[k] = redactObject(v, stats);
    }
    return clean;
  }
  return value;
}

module.exports = {
  REGEX_RULES,
  createRedactionStats,
  redactSecrets,
  redactObject
};
