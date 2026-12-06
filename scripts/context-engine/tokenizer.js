/**
 * Shared Code & QA-Aware Tokenizer (Phase 5.1)
 *
 * Used identically by both the BM25 index builder and query engine so index-time
 * and query-time tokens are guaranteed to align.
 *
 * Key capabilities:
 * - Preserves high-signal QA anchors: Jira ticket IDs (CTMQ-85), API/UI routes
 *   (/api/temps, /orders/long-term), and hyphenated tokens (long-term).
 * - Splits camelCase, PascalCase, acronyms (URLConfig), and snake_case while
 *   keeping the full compound identifier for exact symbol lookups.
 * - Applies safe, lightweight singularization (orders -> order, specialties -> specialty)
 *   without mangling technical terms (status, class, address, css).
 * - Strips only pure language/syntax glue stopwords; domain words (page, test,
 *   order, verify, click) remain indexed so BM25 IDF naturally downweights them.
 */

const STOPWORDS = new Set([
  // English glue
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were',
  'been', 'being', 'have', 'has', 'had', 'not', 'but', 'into', 'onto', 'over',
  'then', 'than', 'when', 'where', 'which', 'while', 'will', 'would', 'should',
  'could', 'can', 'may', 'might', 'must', 'its', 'our', 'your', 'their', 'all',
  'any', 'each', 'some', 'such', 'only', 'also', 'very', 'just', 'about', 'after',
  'before', 'between', 'under', 'above', 'does', 'did', 'doing', 'done',
  // TypeScript / JavaScript syntax boilerplate
  'const', 'let', 'var', 'return', 'async', 'await', 'function', 'import',
  'export', 'default', 'true', 'false', 'null', 'undefined', 'new', 'void',
  'string', 'number', 'boolean', 'object', 'private', 'public', 'protected',
  'readonly', 'static', 'extends', 'implements', 'interface', 'type', 'enum',
  'try', 'catch', 'finally', 'throw', 'else', 'switch', 'case', 'break',
  'continue', 'typeof', 'instanceof', 'super', 'constructor', 'from'
]);

const SINGULAR_EXCEPTIONS = new Set([
  'status', 'class', 'address', 'access', 'success', 'focus', 'pass', 'press',
  'process', 'progress', 'css', 'less', 'this', 'has', 'was', 'does', 'goes',
  'plus', 'minus', 'yes', 'canvas', 'alias', 'basis', 'axis', 'series',
  'species', 'headless', 'exists', 'always', 'sometimes', 'across', 'bypass',
  'harness', 'business', 'previous', 'various', 'focus', 'radius', 'campus'
]);

const EXPLICIT_SINGULAR = {
  statuses: 'status',
  addresses: 'address',
  classes: 'class',
  processes: 'process',
  aliases: 'alias',
  indices: 'index',
  children: 'child'
};

/**
 * Safe, conservative English plural -> singular normalizer.
 */
function normalizePlural(word) {
  if (!word || word.length <= 3) return word;
  if (EXPLICIT_SINGULAR[word]) return EXPLICIT_SINGULAR[word];
  if (SINGULAR_EXCEPTIONS.has(word)) return word;

  if (word.length > 4 && word.endsWith('ies')) {
    return word.slice(0, -3) + 'y';
  }
  if (word.length > 5 && /(ches|shes|xes|zes)$/.test(word)) {
    return word.slice(0, -2);
  }
  if (
    word.endsWith('s') &&
    !word.endsWith('ss') &&
    !word.endsWith('us') &&
    !word.endsWith('is') &&
    !word.endsWith('os') &&
    !word.endsWith('as') &&
    !word.endsWith('es')
  ) {
    return word.slice(0, -1);
  }
  // Regular -es words whose base ends in -e (pages, roles, types, names, modes, files, routes, dates)
  if (
    word.length > 4 &&
    word.endsWith('es') &&
    /[bcdfghjklmnpqrstvwxyz]es$/.test(word) &&
    !/(sses|uses|ises|oses|ases)$/.test(word)
  ) {
    // e.g. pages -> page, types -> type, options -> handled above, fixtures -> fixture
    return word.slice(0, -1);
  }

  return word;
}

/**
 * Splits a single code identifier into sub-tokens (camelCase, PascalCase, acronyms, digits).
 * Example: "LongTermOrdersPage" -> ["Long", "Term", "Orders", "Page"]
 * Example: "URLConfig2" -> ["URL", "Config", "2"]
 */
function splitIdentifier(ident) {
  return ident
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Tokenizes any code or QA text into normalized BM25 tokens.
 *
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
  if (!text || typeof text !== 'string') return [];

  const tokens = [];
  const anchorTicketSet = new Set();

  // 1. Preserve Jira ticket IDs as atomic anchors (e.g., CTMQ-85, CTMQ-1042)
  // Mask them before word splitting so querying "CTMQ-85" returns ONLY CTMQ-85 matches
  // instead of polluting results with every chunk mentioning "ctmq" or "85".
  const ticketRegex = /\b([A-Za-z]{2,10}-\d+)\b/g;
  let match;
  while ((match = ticketRegex.exec(text)) !== null) {
    const key = match[1].toLowerCase();
    anchorTicketSet.add(key);
    tokens.push(key);
  }
  const maskedText = text.replace(ticketRegex, ' ');

  // 2. Preserve UI / API route paths (e.g., /api/temps, /orders/long-term, /login)
  const routeRegex = /(?:^|[\s'"`(,=])(\/[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._:-]+)*)/g;
  while ((match = routeRegex.exec(maskedText)) !== null) {
    const route = match[1].toLowerCase();
    // Skip file paths with extensions like .ts/.js or comment markers like //
    if (route.length > 1 && !route.startsWith('//') && !/\.(ts|js|json|md|png|html)$/.test(route)) {
      tokens.push(route);
    }
  }

  // 3. Preserve kebab-case / hyphenated QA tokens (e.g., long-term, status-options, data-testid)
  const kebabRegex = /\b([a-zA-Z][a-zA-Z0-9]*(?:-[a-zA-Z0-9]+)+)\b/g;
  while ((match = kebabRegex.exec(maskedText)) !== null) {
    const compound = match[1].toLowerCase();
    if (!anchorTicketSet.has(compound) && compound.length <= 40) {
      tokens.push(compound);
    }
  }

  // 4. Tokenize all alphanumeric/underscore identifiers and prose words
  const wordRegex = /[A-Za-z0-9_]+/g;
  while ((match = wordRegex.exec(maskedText)) !== null) {
    const raw = match[0];
    const underscoreParts = raw.split('_').filter(Boolean);

    const subParts = [];
    for (const part of underscoreParts) {
      subParts.push(...splitIdentifier(part));
    }

    // If this was a compound code symbol (e.g., LongTermOrdersPage or verify_mandatory),
    // keep the full lowercase symbol for exact-symbol precision alongside its split parts.
    if (subParts.length > 1) {
      const compact = raw.replace(/_/g, '').toLowerCase();
      if (compact.length >= 4 && compact.length <= 45 && !STOPWORDS.has(compact)) {
        tokens.push(compact);
      }
    }

    for (const sub of subParts) {
      const lower = sub.toLowerCase();
      // Drop pure 1-char noise and very long random hashes
      if (lower.length < 2 || lower.length > 45) continue;
      // Drop pure long numbers (timestamps, port noise) but keep short ticket/HTTP numbers (<= 4 digits)
      if (/^\d+$/.test(lower) && lower.length > 4) continue;
      if (STOPWORDS.has(lower)) continue;

      const normalized = normalizePlural(lower);
      if (normalized.length >= 2 && !STOPWORDS.has(normalized)) {
        tokens.push(normalized);
      }
    }
  }

  return tokens;
}

/**
 * Returns unique query tokens while preserving order.
 */
function tokenizeQuery(query) {
  return Array.from(new Set(tokenize(query)));
}

module.exports = {
  tokenize,
  tokenizeQuery,
  normalizePlural,
  splitIdentifier,
  STOPWORDS
};
