const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ts = require('typescript');
const { buildBm25Index, saveBm25Index } = require('./bm25-index');
const { createRedactionStats, redactObject } = require('../verify/redact');

const REPO_ROOT = path.resolve(__dirname, '../../');
const OUTPUT_DIR = path.join(REPO_ROOT, '.context');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'code-corpus.json');
const BM25_OUTPUT_FILE = path.join(OUTPUT_DIR, 'bm25-code.json');

const TARGET_DIRECTORIES = [
  { dir: 'pages', kind: 'page_object' },
  { dir: 'tests', kind: 'test_spec' },
  { dir: 'fixtures', kind: 'fixture' },
  { dir: 'test-data', kind: 'test_data' },
  { dir: 'utils', kind: 'utility' },
  { dir: 'api', kind: 'utility' }
];

function computeContentHash(chunk) {
  const hash = crypto.createHash('sha256');
  hash.update(String(chunk.id || ''));
  hash.update('|');
  hash.update(String(chunk.signature || ''));
  hash.update('|');
  hash.update(String(chunk.code || chunk.text || ''));
  if (Array.isArray(chunk.properties) && chunk.properties.length > 0) {
    hash.update('|props:');
    hash.update(chunk.properties.join(','));
  }
  if (Array.isArray(chunk.methodsSummary) && chunk.methodsSummary.length > 0) {
    hash.update('|methods:');
    hash.update(chunk.methodsSummary.map(m => m.name || m.signature).join(','));
  }
  return hash.digest('hex').slice(0, 16);
}

/**
 * Extracts string literals and locator calls from an AST node
 */
function extractLocators(sourceFile, node) {
  const locators = [];

  function visit(child) {
    if (ts.isCallExpression(child)) {
      const text = child.expression.getText(sourceFile);
      if (
        text.includes('getBy') ||
        text.includes('locator') ||
        text.includes('waitForSelector')
      ) {
        locators.push(child.getText(sourceFile));
      }
    }
    ts.forEachChild(child, visit);
  }

  visit(node);
  return Array.from(new Set(locators));
}

/**
 * Parses Page Object classes, constructors, properties, and methods
 */
function parsePageObject(sourceFile, relPath) {
  const chunks = [];

  function visit(node) {
    if (ts.isClassDeclaration(node) && node.name) {
      const className = node.name.text;
      const classStart = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      const classEnd = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1;

      // Extract heritage / base class (e.g., extends BasePage)
      let baseClass = null;
      if (node.heritageClauses) {
        for (const clause of node.heritageClauses) {
          if (clause.token === ts.SyntaxKind.ExtendsKeyword && clause.types.length > 0) {
            baseClass = clause.types[0].expression.getText(sourceFile);
          }
        }
      }

      // Extract property names (locator fields)
      const properties = [];
      node.members.forEach(member => {
        if (ts.isPropertyDeclaration(member) && member.name) {
          properties.push(member.name.getText(sourceFile));
        }
      });

      // Extract constructor and locators catalog
      const constructorNode = node.members.find(m => ts.isConstructorDeclaration(m));
      const locators = constructorNode ? extractLocators(sourceFile, constructorNode) : [];

      const methodsSummary = [];
      const methodChunks = [];

      // Extract each method as an independent chunk
      node.members.forEach(member => {
        if (ts.isMethodDeclaration(member) && member.name) {
          const methodName = member.name.getText(sourceFile);
          const methodStart = sourceFile.getLineAndCharacterOfPosition(member.getStart(sourceFile)).line + 1;
          const methodEnd = sourceFile.getLineAndCharacterOfPosition(member.getEnd()).line + 1;
          const methodLocators = extractLocators(sourceFile, member);

          // Get parameters
          const params = member.parameters.map(p => p.getText(sourceFile)).join(', ');
          const isAsync = member.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
          const sig = `${isAsync ? 'async ' : ''}${methodName}(${params})`;

          methodsSummary.push({
            name: methodName,
            signature: sig,
            startLine: methodStart,
            endLine: methodEnd
          });

          methodChunks.push({
            id: `${relPath}#${className}.${methodName}`,
            file: relPath,
            kind: 'method',
            parent: className,
            name: methodName,
            startLine: methodStart,
            endLine: methodEnd,
            signature: sig,
            locatorsUsed: methodLocators,
            code: member.getText(sourceFile)
          });
        }
      });

      chunks.push({
        id: `${relPath}#${className}`,
        file: relPath,
        kind: 'class',
        parent: baseClass,
        name: className,
        startLine: classStart,
        endLine: classEnd,
        properties,
        locatorsDefined: locators,
        methodsSummary,
        signature: `class ${className}${baseClass ? ` extends ${baseClass}` : ''}`,
        code: node.getText(sourceFile).slice(0, 400) + '...'
      });

      chunks.push(...methodChunks);
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return chunks;
}

/**
 * Parses Playwright custom fixture definitions (type aliases, baseTest.extend entries, helper functions)
 */
function parseFixtures(sourceFile, relPath) {
  const chunks = [];
  const fixtureTypes = Object.create(null);

  sourceFile.statements.forEach(stmt => {
    // Capture `type TestFixtures = { loginPage: LoginPage; ... }`
    if (ts.isTypeAliasDeclaration(stmt) && stmt.name && ts.isTypeLiteralNode(stmt.type)) {
      const typeName = stmt.name.text;
      const startLine = sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile)).line + 1;
      const endLine = sourceFile.getLineAndCharacterOfPosition(stmt.getEnd()).line + 1;
      const members = [];

      stmt.type.members.forEach(m => {
        if (ts.isPropertySignature(m) && m.name) {
          const propName = m.name.getText(sourceFile);
          const propType = m.type ? m.type.getText(sourceFile) : 'unknown';
          members.push(propName);
          fixtureTypes[propName] = propType;
        }
      });

      chunks.push({
        id: `${relPath}#${typeName}`,
        file: relPath,
        kind: 'fixture',
        parent: 'TestFixturesType',
        name: typeName,
        startLine,
        endLine,
        properties: members,
        fixtures: members,
        signature: `type ${typeName} (${members.length} fixtures)`,
        code: stmt.getText(sourceFile)
      });
    }

    // Capture helper functions (e.g., ensureAuthenticated, cookiesMatchStagingHost)
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      const fnName = stmt.name.text;
      const startLine = sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile)).line + 1;
      const endLine = sourceFile.getLineAndCharacterOfPosition(stmt.getEnd()).line + 1;
      const params = stmt.parameters.map(p => p.getText(sourceFile)).join(', ');
      const isAsync = stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
      const sig = `${isAsync ? 'async ' : ''}function ${fnName}(${params})`;

      chunks.push({
        id: `${relPath}#${fnName}`,
        file: relPath,
        kind: 'fixture',
        parent: 'FixtureHelper',
        name: fnName,
        startLine,
        endLine,
        signature: sig,
        locatorsUsed: extractLocators(sourceFile, stmt),
        code: stmt.getText(sourceFile)
      });
    }

    // Capture `export const test = baseTest.extend<TestFixtures>({ fixtureName: async (...) => ... })`
    if (ts.isVariableStatement(stmt)) {
      stmt.declarationList.declarations.forEach(decl => {
        if (
          decl.initializer &&
          ts.isCallExpression(decl.initializer) &&
          decl.initializer.expression.getText(sourceFile).includes('.extend') &&
          decl.initializer.arguments.length > 0 &&
          ts.isObjectLiteralExpression(decl.initializer.arguments[0])
        ) {
          const objLit = decl.initializer.arguments[0];
          objLit.properties.forEach(prop => {
            if (ts.isPropertyAssignment(prop) && prop.name) {
              const fixtureName = prop.name.getText(sourceFile);
              const startLine = sourceFile.getLineAndCharacterOfPosition(prop.getStart(sourceFile)).line + 1;
              const endLine = sourceFile.getLineAndCharacterOfPosition(prop.getEnd()).line + 1;
              const returnType = fixtureTypes[fixtureName] || 'Fixture';

              chunks.push({
                id: `${relPath}#fixture.${fixtureName}`,
                file: relPath,
                kind: 'fixture',
                parent: 'customFixtures',
                name: fixtureName,
                startLine,
                endLine,
                fixtures: [fixtureName],
                signature: `fixture ${fixtureName}: ${returnType}`,
                locatorsUsed: extractLocators(sourceFile, prop),
                code: prop.getText(sourceFile)
              });
            }
          });
        }
      });
    }
  });

  return chunks;
}

/**
 * Parses utility files (`utils/*.ts`) for classes, exported functions, interfaces, and helper constants
 */
function parseUtility(sourceFile, relPath) {
  const chunks = [];
  const baseName = path.basename(relPath, '.ts');

  // Include classes & their methods via parsePageObject, tagged as utility class/method
  const classChunks = parsePageObject(sourceFile, relPath);
  for (const c of classChunks) {
    if (c.kind === 'class') {
      c.kind = 'util';
      c.parent = c.parent || baseName;
    }
    chunks.push(c);
  }

  sourceFile.statements.forEach(stmt => {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      const fnName = stmt.name.text;
      const startLine = sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile)).line + 1;
      const endLine = sourceFile.getLineAndCharacterOfPosition(stmt.getEnd()).line + 1;
      const params = stmt.parameters.map(p => p.getText(sourceFile)).join(', ');
      const isAsync = stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
      const isExported = stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
      const sig = `${isExported ? 'export ' : ''}${isAsync ? 'async ' : ''}function ${fnName}(${params})`;

      chunks.push({
        id: `${relPath}#${fnName}`,
        file: relPath,
        kind: 'util',
        parent: baseName,
        name: fnName,
        startLine,
        endLine,
        signature: sig,
        code: stmt.getText(sourceFile)
      });
    } else if (ts.isInterfaceDeclaration(stmt) && stmt.name) {
      const name = stmt.name.text;
      const startLine = sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile)).line + 1;
      const endLine = sourceFile.getLineAndCharacterOfPosition(stmt.getEnd()).line + 1;
      const fields = stmt.members
        .filter(m => ts.isPropertySignature(m) && m.name)
        .map(m => m.name.getText(sourceFile));

      chunks.push({
        id: `${relPath}#${name}`,
        file: relPath,
        kind: 'util',
        parent: baseName,
        name,
        startLine,
        endLine,
        properties: fields,
        signature: `interface ${name} { ${fields.join(', ')} }`,
        code: stmt.getText(sourceFile)
      });
    } else if (ts.isVariableStatement(stmt)) {
      const isExported = stmt.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
      if (!isExported) return;
      stmt.declarationList.declarations.forEach(decl => {
        if (ts.isIdentifier(decl.name) && decl.initializer) {
          const name = decl.name.text;
          const startLine = sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile)).line + 1;
          const endLine = sourceFile.getLineAndCharacterOfPosition(stmt.getEnd()).line + 1;
          chunks.push({
            id: `${relPath}#${name}`,
            file: relPath,
            kind: 'util',
            parent: baseName,
            name,
            startLine,
            endLine,
            signature: `export const ${name}`,
            code: stmt.getText(sourceFile)
          });
        }
      });
    }
  });

  return chunks;
}

/**
 * Parses test-data files for exported interfaces, types, and data objects
 */
function parseTestData(sourceFile, relPath) {
  const chunks = [];

  function visit(node) {
    if (ts.isInterfaceDeclaration(node) && node.name) {
      const name = node.name.text;
      const startLine = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      const endLine = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
      const fields = node.members
        .filter(m => ts.isPropertySignature(m) && m.name)
        .map(m => m.name.getText(sourceFile));

      chunks.push({
        id: `${relPath}#${name}`,
        file: relPath,
        kind: 'data',
        parent: 'interface',
        name,
        startLine,
        endLine,
        properties: fields,
        signature: `interface ${name} { ${fields.join(', ')} }`,
        code: node.getText(sourceFile)
      });
    } else if (ts.isVariableStatement(node)) {
      node.declarationList.declarations.forEach(decl => {
        if (ts.isIdentifier(decl.name) && decl.initializer) {
          const name = decl.name.text;
          const startLine = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
          const endLine = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
          const keys = [];
          if (ts.isObjectLiteralExpression(decl.initializer)) {
            decl.initializer.properties.forEach(prop => {
              if (prop.name) {
                keys.push(prop.name.getText(sourceFile));
              }
            });
          }
          chunks.push({
            id: `${relPath}#${name}`,
            file: relPath,
            kind: 'data',
            parent: 'const',
            name,
            startLine,
            endLine,
            properties: keys,
            signature: `const ${name} (${keys.join(', ')})`,
            code: node.getText(sourceFile).slice(0, 400)
          });
        }
      });
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return chunks;
}

/**
 * Parses Playwright test files for test.describe and test(...) blocks
 */
function parseTestSpec(sourceFile, relPath) {
  const chunks = [];
  let currentSuite = 'Root';

  function visit(node) {
    if (ts.isCallExpression(node)) {
      const exprText = node.expression.getText(sourceFile);

      // Check for test.describe(...)
      if (exprText === 'test.describe' && node.arguments.length > 0) {
        const suiteTitle = node.arguments[0].getText(sourceFile).replace(/['"]/g, '');
        currentSuite = suiteTitle;
      }

      // Check for test('...', async ({ fixtures }) => { ... })
      if (
        (exprText === 'test' || exprText === 'test.only' || exprText === 'test.skip') &&
        node.arguments.length >= 2
      ) {
        const titleArg = node.arguments[0];
        const title = ts.isStringLiteral(titleArg) ? titleArg.text : titleArg.getText(sourceFile).replace(/['"]/g, '');

        const testStart = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
        const testEnd = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
        const testLocators = extractLocators(sourceFile, node);

        // Extract fixtures used
        const fnArg = node.arguments[1];
        let fixturesUsed = [];
        if (fnArg && (ts.isArrowFunction(fnArg) || ts.isFunctionExpression(fnArg))) {
          if (fnArg.parameters.length > 0) {
            fixturesUsed = fnArg.parameters[0].getText(sourceFile).replace(/[{}]/g, '').split(',').map(s => s.trim()).filter(Boolean);
          }
        }

        chunks.push({
          id: `${relPath}#${title.slice(0, 50).replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          file: relPath,
          kind: 'test',
          parent: currentSuite,
          name: title,
          startLine: testStart,
          endLine: testEnd,
          fixtures: fixturesUsed,
          locatorsUsed: testLocators,
          code: node.getText(sourceFile)
        });
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return chunks;
}

function collectTsFiles(dirPath) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

/**
 * Main chunking coordinator (Corpus 3: TypeScript Code Corpus v2)
 */
function buildCodeCorpus(options = {}) {
  const silent = Boolean(options.silent);
  if (!silent) console.log('🚀 Starting AST Code Chunker v2 (Corpus 3)...');

  const allChunks = [];
  const redactionStats = createRedactionStats();
  const stats = {
    pageObjects: 0,
    methods: 0,
    tests: 0,
    testData: 0,
    fixtures: 0,
    utils: 0,
    filesProcessed: 0
  };

  TARGET_DIRECTORIES.forEach(({ dir, kind }) => {
    const fullDir = path.join(REPO_ROOT, dir);
    if (!fs.existsSync(fullDir)) return;

    const filePaths = collectTsFiles(fullDir);

    filePaths.forEach(filePath => {
      const relPath = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
      const content = fs.readFileSync(filePath, 'utf-8');

      const sourceFile = ts.createSourceFile(
        relPath,
        content,
        ts.ScriptTarget.Latest,
        true
      );

      stats.filesProcessed++;

      let fileChunks = [];
      if (kind === 'page_object') {
        fileChunks = parsePageObject(sourceFile, relPath);
      } else if (kind === 'test_spec') {
        fileChunks = parseTestSpec(sourceFile, relPath);
      } else if (kind === 'test_data') {
        fileChunks = parseTestData(sourceFile, relPath);
      } else if (kind === 'fixture') {
        fileChunks = parseFixtures(sourceFile, relPath);
      } else if (kind === 'utility') {
        fileChunks = parseUtility(sourceFile, relPath);
      }

      fileChunks.forEach(rawChunk => {
        const chunk = redactObject(rawChunk, redactionStats);
        chunk.corpus = 'code';
        chunk.contentHash = computeContentHash(chunk);

        if (chunk.kind === 'class') stats.pageObjects++;
        if (chunk.kind === 'method') stats.methods++;
        if (chunk.kind === 'test') stats.tests++;
        if (chunk.kind === 'data') stats.testData++;
        if (chunk.kind === 'fixture') stats.fixtures++;
        if (chunk.kind === 'util') stats.utils++;

        allChunks.push(chunk);
      });
    });
  });

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const corpus = {
    metadata: {
      corpusName: 'code',
      generatedAt: new Date().toISOString(),
      generator: 'AST Symbol Chunker v2.0 (Phase 5.2)',
      totalFilesScanned: stats.filesProcessed,
      totalChunks: allChunks.length,
      redactions: redactionStats.totalRedactions,
      stats
    },
    chunks: allChunks
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(corpus, null, 2), 'utf-8');

  const bm25Start = Date.now();
  const bm25Index = buildBm25Index(allChunks, {
    corpusName: 'code',
    corpusGeneratedAt: corpus.metadata.generatedAt
  });
  saveBm25Index(bm25Index, BM25_OUTPUT_FILE);
  const bm25ElapsedMs = Date.now() - bm25Start;

  if (!silent) {
    console.log(`✅ Code Corpus generated: ${path.relative(REPO_ROOT, OUTPUT_FILE)}`);
    console.log(`✅ Code BM25F Index generated: ${path.relative(REPO_ROOT, BM25_OUTPUT_FILE)} (${bm25ElapsedMs}ms)`);
    console.log(`📊 Code Corpus Statistics:`);
    console.log(`   - Files Processed: ${stats.filesProcessed}`);
    console.log(`   - Page Object Classes: ${stats.pageObjects} | Page Methods: ${stats.methods}`);
    console.log(`   - Fixtures: ${stats.fixtures} | Utils: ${stats.utils} | Test Data: ${stats.testData} | Tests: ${stats.tests}`);
    console.log(`   - Total Chunks: ${allChunks.length} | Redacted Secrets: ${redactionStats.totalRedactions}`);
    console.log(`   - BM25 Vocabulary: ${bm25Index.metadata.vocabSize} unique terms (avgDocLen: ${bm25Index.metadata.avgDocLength})`);
  }

  return { corpus, bm25Index };
}

if (require.main === module) {
  buildCodeCorpus();
}

module.exports = { buildCodeCorpus };
