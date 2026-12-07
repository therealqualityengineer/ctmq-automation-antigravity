/**
 * Impact & Affected-Specs Analyzer (Phase 6.1)
 *
 * Uses the Partitioned Knowledge Graph (`.context/graph-structural.json` & `.context/graph-tickets.json`)
 * to determine which Playwright specs, Page Objects, and Gotchas are impacted by:
 *   - Changed files (`pages/OrdersPage.ts`, `test-data/ordersData.ts`, `utils/testCleanup.ts`, `fixtures/customFixtures.ts`)
 *   - A Jira ticket key (`CTMQ-86`)
 *   - A domain module (`orders`, `temps`, `clients`, `shifts`, `admin`)
 *   - Live git changes (`--git-diff` or `--git-diff main`)
 *
 * Usage:
 *   npm run graph:affected -- pages/OrdersPage.ts
 *   npm run graph:affected -- CTMQ-86
 *   npm run graph:affected -- --module orders
 *   npm run graph:affected -- --git-diff
 *   npm run graph:affected -- pages/OrdersPage.ts --json
 */

const path = require('path');
const { execSync } = require('child_process');
const { loadStructuralGraph, loadTicketsGraph } = require('./graph-builder');

const REPO_ROOT = path.resolve(__dirname, '../../');

function normalizeInputFile(raw) {
  return String(raw || '').replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Resolves a list of target files, tickets, or modules into impacted specs, pages, and gotchas.
 */
function findAffectedSpecs({ files = [], tickets = [], modules = [] } = {}) {
  const structural = loadStructuralGraph();
  const ticketsGraph = loadTicketsGraph();

  const directSpecs = new Map();
  const transitiveSpecs = new Map();
  const impactedPages = new Set();
  const relatedGotchas = new Map();
  const matchedSeeds = [];

  // Helper: reverse-BFS through structural graph from any changed code node to dependent specs
  function propagateToSpecs(startNodeId, reasonLabel) {
    if (!structural.nodes[startNodeId]) return;
    matchedSeeds.push(startNodeId);

    const visited = new Map([[startNodeId, 0]]);
    const queue = [{ id: startNodeId, hop: 0, chain: [startNodeId] }];

    while (queue.length > 0) {
      const { id, hop, chain } = queue.shift();
      const node = structural.nodes[id];

      if (node.type === 'spec') {
        const entry = {
          file: node.file,
          testCount: node.testCount || 0,
          hop,
          reason: reasonLabel,
          chain
        };
        if (hop <= 2) {
          if (!directSpecs.has(node.file) || directSpecs.get(node.file).hop > hop) {
            directSpecs.set(node.file, entry);
          }
        } else if (!directSpecs.has(node.file)) {
          if (!transitiveSpecs.has(node.file) || transitiveSpecs.get(node.file).hop > hop) {
            transitiveSpecs.set(node.file, entry);
          }
        }
        continue;
      }

      if (node.type === 'page_object') {
        impactedPages.add(node.file);
        // Collect attached gotchas
        for (const out of structural.adjacency[id] || []) {
          if (out.relation === 'has_gotcha' && structural.nodes[out.to]) {
            const g = structural.nodes[out.to];
            relatedGotchas.set(g.id, {
              name: g.name,
              file: g.file,
              startLine: g.startLine,
              endLine: g.endLine,
              module: g.module
            });
          }
        }
      }

      if (hop >= 4) continue;

      // Follow reverse edges:
      //   page_object <- extends <- childPage
      //   page_object <- instantiates <- fixture <- uses_fixture <- spec
      //   test_data   <- imports_data <- page_object / spec
      //   util        <- imports_util / uses_util <- fixture / page_object / spec
      //   page_object <- imports_page <- spec / page_object
      for (const rev of structural.reverseAdjacency[id] || []) {
        const allowedReverse = new Set([
          'extends',
          'instantiates',
          'uses_fixture',
          'imports_data',
          'imports_util',
          'uses_util',
          'imports_page'
        ]);
        if (!allowedReverse.has(rev.relation)) continue;
        if (!visited.has(rev.from)) {
          visited.set(rev.from, hop + 1);
          queue.push({ id: rev.from, hop: hop + 1, chain: [...chain, rev.from] });
        }
      }
    }
  }

  // 1. Process changed files
  for (const rawFile of files) {
    const rel = normalizeInputFile(rawFile);
    if (rel.startsWith('tests/') && structural.nodes[`spec:${rel}`]) {
      propagateToSpecs(`spec:${rel}`, `modified spec (${rel})`);
    } else if (rel.startsWith('pages/') && structural.nodes[`page:${rel}`]) {
      propagateToSpecs(`page:${rel}`, `modified Page Object (${rel})`);
    } else if (rel.startsWith('test-data/') && structural.nodes[`data:${rel}`]) {
      propagateToSpecs(`data:${rel}`, `modified test-data (${rel})`);
    } else if (rel.startsWith('utils/') && structural.nodes[`util:${rel}`]) {
      propagateToSpecs(`util:${rel}`, `modified util (${rel})`);
    } else if (rel === 'fixtures/customFixtures.ts') {
      // Every spec using customFixtures is affected
      for (const node of Object.values(structural.nodes)) {
        if (node.type === 'fixture') {
          propagateToSpecs(node.id, 'modified fixtures/customFixtures.ts');
        }
      }
    } else if (rel.startsWith('test-plans/')) {
      const m = rel.match(/(CTMQ-\d+)/i);
      if (m) tickets.push(m[1].toUpperCase());
    }
  }

  // 2. Process Jira tickets via tickets graph
  for (const rawTicket of tickets) {
    const key = String(rawTicket).toUpperCase();
    const ticketId = `ticket:${key}`;
    if (!ticketsGraph.nodes[ticketId]) continue;
    matchedSeeds.push(ticketId);

    for (const out of ticketsGraph.adjacency[ticketId] || []) {
      if (out.relation === 'verified_by_spec' && ticketsGraph.nodes[out.to]) {
        const specFile = ticketsGraph.nodes[out.to].file;
        directSpecs.set(specFile, {
          file: specFile,
          testCount: structural.nodes[`spec:${specFile}`]?.testCount || 0,
          hop: 1,
          reason: `verified_by_spec (${key})`,
          chain: [ticketId, out.to]
        });
      }
      if (out.relation === 'belongs_to_module' && ticketsGraph.nodes[out.to]) {
        const modName = ticketsGraph.nodes[out.to].name;
        for (const node of Object.values(structural.nodes)) {
          if (node.type === 'gotcha' && node.module === modName) {
            relatedGotchas.set(node.id, {
              name: node.name,
              file: node.file,
              startLine: node.startLine,
              endLine: node.endLine,
              module: node.module
            });
          }
        }
      }
    }
  }

  // 3. Process module filters
  for (const rawMod of modules) {
    const mod = String(rawMod).toLowerCase();
    matchedSeeds.push(`module:${mod}`);
    for (const node of Object.values(structural.nodes)) {
      if (node.type === 'spec' && node.module === mod) {
        directSpecs.set(node.file, {
          file: node.file,
          testCount: node.testCount || 0,
          hop: 1,
          reason: `module:${mod}`,
          chain: [`module:${mod}`, node.id]
        });
      } else if (node.type === 'page_object' && node.module === mod) {
        impactedPages.add(node.file);
      } else if (node.type === 'gotcha' && node.module === mod) {
        relatedGotchas.set(node.id, {
          name: node.name,
          file: node.file,
          startLine: node.startLine,
          endLine: node.endLine,
          module: node.module
        });
      }
    }
  }

  const directList = Array.from(directSpecs.values()).sort((a, b) => a.file.localeCompare(b.file));
  const transitiveList = Array.from(transitiveSpecs.values()).sort((a, b) => a.file.localeCompare(b.file));
  const allSpecFiles = Array.from(
    new Set([...directList.map(s => s.file), ...transitiveList.map(s => s.file)])
  ).sort();

  return {
    seeds: Array.from(new Set(matchedSeeds)),
    directSpecs: directList,
    transitiveSpecs: transitiveList,
    allSpecs: allSpecFiles,
    impactedPages: Array.from(impactedPages).sort(),
    relatedGotchas: Array.from(relatedGotchas.values()),
    playwrightCommand:
      allSpecFiles.length > 0 ? `npx playwright test ${allSpecFiles.join(' ')}` : null
  };
}

function getGitDiffFiles(baseRef = null) {
  try {
    const cmd = baseRef
      ? `git diff --name-only ${baseRef}...HEAD`
      : 'git diff --name-only HEAD';
    const out = execSync(cmd, { cwd: REPO_ROOT, encoding: 'utf-8' });
    const untracked = execSync('git ls-files --others --exclude-standard', {
      cwd: REPO_ROOT,
      encoding: 'utf-8'
    });
    return Array.from(
      new Set(
        `${out}\n${untracked}`
          .split(/\r?\n/)
          .map(s => s.trim())
          .filter(Boolean)
      )
    );
  } catch {
    return [];
  }
}

function parseCliArgs(argv = process.argv.slice(2)) {
  const files = [];
  const tickets = [];
  const modules = [];
  let gitDiff = false;
  let gitBase = null;
  let json = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--git-diff') {
      gitDiff = true;
      if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        gitBase = argv[i + 1];
        i++;
      }
    } else if (a === '--module' && argv[i + 1]) {
      modules.push(argv[i + 1]);
      i++;
    } else if (a === '--ticket' && argv[i + 1]) {
      tickets.push(argv[i + 1]);
      i++;
    } else if (a === '--json') {
      json = true;
    } else if (/^[A-Z][A-Z0-9]+-\d+$/i.test(a)) {
      tickets.push(a.toUpperCase());
    } else if (!a.startsWith('--')) {
      files.push(a);
    }
  }

  if (gitDiff) {
    files.push(...getGitDiffFiles(gitBase));
  }

  return { files, tickets, modules, json };
}

function runCli() {
  const args = parseCliArgs();
  if (args.files.length === 0 && args.tickets.length === 0 && args.modules.length === 0) {
    console.error(
      'Usage: npm run graph:affected -- <file|CTMQ-XX|--module name|--git-diff [baseRef]> [--json]'
    );
    process.exit(1);
  }

  const res = findAffectedSpecs(args);
  if (args.json) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  console.log('\n🎯 Knowledge Graph Impact Analysis (affected-specs)');
  console.log('='.repeat(72));
  console.log(`Seeds (${res.seeds.length}): ${res.seeds.join(', ') || '(none matched)'}`);

  if (res.directSpecs.length > 0) {
    console.log(`\n📌 Directly Affected Specs (${res.directSpecs.length}):`);
    for (const s of res.directSpecs) {
      console.log(`  • ${s.file} (${s.testCount} tests) — ${s.reason} [hop ${s.hop}]`);
    }
  }

  if (res.transitiveSpecs.length > 0) {
    console.log(`\n🔗 Transitively Affected Specs (${res.transitiveSpecs.length}):`);
    for (const s of res.transitiveSpecs) {
      console.log(`  • ${s.file} (${s.testCount} tests) — ${s.reason} [hop ${s.hop}]`);
    }
  }

  if (res.relatedGotchas.length > 0) {
    console.log(`\n⚠️  Related Gotchas (${res.relatedGotchas.length}):`);
    for (const g of res.relatedGotchas) {
      console.log(`  • ${g.name} (${g.file}:${g.startLine}-${g.endLine})`);
    }
  }

  if (res.playwrightCommand) {
    console.log(`\n▶️  Recommended Run Command:\n   ${res.playwrightCommand}`);
  } else {
    console.log('\nℹ️  No specs impacted by the provided targets.');
  }
  console.log('='.repeat(72) + '\n');
}

if (require.main === module) {
  runCli();
}

module.exports = { findAffectedSpecs, getGitDiffFiles };
