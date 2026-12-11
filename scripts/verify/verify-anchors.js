/**
 * Phase 7.3 — Mechanical Anchor & Citation Integrity Validator (`verify-anchors.js`)
 *
 * Verifies that every file + line-range anchor stored across:
 *   - `.context/code-corpus.json`
 *   - `.context/docs-corpus.json`
 *   - `.context/jira-corpus.json` (local `test-plans/` files)
 *   - `.context/graph-structural.json` (file nodes)
 *   - `context_docs/*.md` local markdown relative links (`../...`, `./...`)
 * resolves to an existing file on disk with valid in-bounds `[startLine, endLine]` ranges.
 *
 * Fails closed (exit 1) if any stale file path or out-of-bounds line range is detected.
 *
 * Usage:
 *   node scripts/verify/verify-anchors.js [--json]
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../');

function createLineCountCache(rootDir) {
  const cache = new Map();
  return function getLineCount(relPath) {
    if (cache.has(relPath)) return cache.get(relPath);
    const abs = path.resolve(rootDir, relPath);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      cache.set(relPath, -1);
      return -1;
    }
    const count = fs.readFileSync(abs, 'utf-8').split(/\r?\n/).length;
    cache.set(relPath, count);
    return count;
  };
}

function validateCorpusAnchors(corpusFile, rootDir, getLineCount, errors, stats) {
  const abs = path.join(rootDir, '.context', corpusFile);
  if (!fs.existsSync(abs)) {
    errors.push({ source: `.context/${corpusFile}`, issue: 'Missing corpus JSON file' });
    return;
  }

  const data = JSON.parse(fs.readFileSync(abs, 'utf-8'));
  const chunks = data.chunks || [];

  for (const chunk of chunks) {
    const file = chunk.file;
    if (!file || file.startsWith('jira://')) continue; // Virtual Jira URI, not a local disk file

    stats.checkedAnchors++;
    const lineCount = getLineCount(file);
    if (lineCount === -1) {
      errors.push({
        source: `.context/${corpusFile}`,
        id: chunk.id,
        file,
        issue: 'Referenced file does not exist on disk'
      });
      continue;
    }

    if (typeof chunk.startLine === 'number' && typeof chunk.endLine === 'number') {
      if (chunk.startLine < 1 || chunk.endLine < chunk.startLine || chunk.endLine > lineCount) {
        errors.push({
          source: `.context/${corpusFile}`,
          id: chunk.id,
          file,
          range: `L${chunk.startLine}-${chunk.endLine}`,
          actualLines: lineCount,
          issue: `Line range out of bounds (file has ${lineCount} lines)`
        });
      }
    }
  }
}

function validateStructuralGraphAnchors(rootDir, getLineCount, errors, stats) {
  const abs = path.join(rootDir, '.context', 'graph-structural.json');
  if (!fs.existsSync(abs)) {
    errors.push({ source: '.context/graph-structural.json', issue: 'Missing structural graph file' });
    return;
  }

  const graph = JSON.parse(fs.readFileSync(abs, 'utf-8'));
  const nodes = Object.values(graph.nodes || {});
  for (const node of nodes) {
    if (!node.file || node.file.startsWith('jira://')) continue;
    stats.checkedAnchors++;
    if (getLineCount(node.file) === -1) {
      errors.push({
        source: '.context/graph-structural.json',
        id: node.id,
        file: node.file,
        issue: 'Graph node references missing file'
      });
    }
  }
}

function validateContextDocLinks(rootDir, errors, stats) {
  const docsDir = path.join(rootDir, 'context_docs');
  if (!fs.existsSync(docsDir)) return;

  const mdFiles = fs.readdirSync(docsDir).filter(f => f.endsWith('.md'));
  // Matches markdown links `[label](relative/path)` skipping http(s), mailto, file://, and #anchors
  const linkRe = /\[[^\]]+\]\(([^)\s]+)\)/g;

  for (const file of mdFiles) {
    const absDoc = path.join(docsDir, file);
    const relDoc = `context_docs/${file}`;
    const lines = fs.readFileSync(absDoc, 'utf-8').split(/\r?\n/);

    let inCodeFence = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        inCodeFence = !inCodeFence;
        continue;
      }
      if (inCodeFence) continue;

      linkRe.lastIndex = 0;
      let m;
      while ((m = linkRe.exec(line)) !== null) {
        const rawTarget = m[1];
        if (
          rawTarget.startsWith('http://') ||
          rawTarget.startsWith('https://') ||
          rawTarget.startsWith('mailto:') ||
          rawTarget.startsWith('file://') ||
          rawTarget.startsWith('#')
        ) {
          continue;
        }
        const [targetPath] = rawTarget.split('#');
        if (!targetPath) continue;
        // Skip gitignored scratch links which may vary across machines
        if (targetPath.includes('scratch/')) continue;

        stats.checkedDocLinks++;
        const resolved = path.resolve(path.dirname(absDoc), targetPath);
        if (!fs.existsSync(resolved)) {
          errors.push({
            source: `${relDoc}:${i + 1}`,
            file: targetPath,
            issue: 'Broken relative Markdown link'
          });
        }
      }
    }
  }
}

function runVerifyAnchors(options = {}) {
  const start = Date.now();
  const rootDir = options.rootDir || REPO_ROOT;
  const getLineCount = createLineCountCache(rootDir);
  const errors = [];
  const stats = { checkedAnchors: 0, checkedDocLinks: 0 };

  validateCorpusAnchors('code-corpus.json', rootDir, getLineCount, errors, stats);
  validateCorpusAnchors('docs-corpus.json', rootDir, getLineCount, errors, stats);
  validateCorpusAnchors('jira-corpus.json', rootDir, getLineCount, errors, stats);
  validateStructuralGraphAnchors(rootDir, getLineCount, errors, stats);
  validateContextDocLinks(rootDir, errors, stats);

  return {
    validator: 'verify-anchors',
    passed: errors.length === 0,
    checkedAnchors: stats.checkedAnchors,
    checkedDocLinks: stats.checkedDocLinks,
    errorCount: errors.length,
    errors,
    elapsedMs: Date.now() - start
  };
}

function main() {
  const json = process.argv.includes('--json');
  const result = runVerifyAnchors();

  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `\n⚓ Anchor Integrity Validator — ${result.checkedAnchors} corpus/graph anchors + ` +
      `${result.checkedDocLinks} doc links checked in ${result.elapsedMs}ms`
    );
    if (result.passed) {
      console.log('   ✅ PASS — All file paths, line ranges, and doc links resolve cleanly.');
    } else {
      console.error(`   ❌ FAIL — Found ${result.errorCount} broken/stale anchor(s):`);
      for (const e of result.errors.slice(0, 25)) {
        console.error(`      • [${e.source}] ${e.file || e.id || ''} — ${e.issue}`);
      }
      console.error('   💡 TIP: Run `npm run index:sync` if source line numbers shifted after edits.');
    }
  }

  if (!result.passed) process.exit(1);
}

if (require.main === module) {
  main();
}

module.exports = { runVerifyAnchors };
