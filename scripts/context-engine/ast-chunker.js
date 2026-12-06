const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { buildBm25Index, saveBm25Index } = require('./bm25-index');

const REPO_ROOT = path.resolve(__dirname, '../../');
const OUTPUT_DIR = path.join(REPO_ROOT, '.context');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'code-corpus.json');
const BM25_OUTPUT_FILE = path.join(OUTPUT_DIR, 'bm25-code.json');

const TARGET_DIRECTORIES = [
  { dir: 'pages', kind: 'page_object' },
  { dir: 'tests', kind: 'test_spec' },
  { dir: 'fixtures', kind: 'fixture' },
  { dir: 'test-data', kind: 'test_data' }
];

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

/**
 * Main chunking coordinator
 */
function buildCodeCorpus() {
  console.log('🚀 Starting AST Code Chunker...');
  const allChunks = [];
  const stats = {
    pageObjects: 0,
    methods: 0,
    tests: 0,
    testData: 0,
    filesProcessed: 0
  };

  TARGET_DIRECTORIES.forEach(({ dir, kind }) => {
    const fullDir = path.join(REPO_ROOT, dir);
    if (!fs.existsSync(fullDir)) return;

    const files = fs.readdirSync(fullDir).filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'));

    files.forEach(file => {
      const filePath = path.join(fullDir, file);
      const relPath = path.relative(REPO_ROOT, filePath);
      const content = fs.readFileSync(filePath, 'utf-8');

      const sourceFile = ts.createSourceFile(
        file,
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
      } else {
        fileChunks = parsePageObject(sourceFile, relPath);
      }

      fileChunks.forEach(chunk => {
        if (chunk.kind === 'class') stats.pageObjects++;
        if (chunk.kind === 'method') stats.methods++;
        if (chunk.kind === 'test') stats.tests++;
        if (chunk.kind === 'data') stats.testData++;
      });

      allChunks.push(...fileChunks);
    });
  });

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const corpus = {
    metadata: {
      generatedAt: new Date().toISOString(),
      generator: 'AST Symbol Chunker v1.1',
      totalFilesScanned: stats.filesProcessed,
      totalChunks: allChunks.length,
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

  console.log(`✅ Code Corpus successfully generated at: ${path.relative(REPO_ROOT, OUTPUT_FILE)}`);
  console.log(`✅ BM25 Index successfully generated at: ${path.relative(REPO_ROOT, BM25_OUTPUT_FILE)} (${bm25ElapsedMs}ms)`);
  console.log(`📊 Statistics:`);
  console.log(`   - Files Processed: ${stats.filesProcessed}`);
  console.log(`   - Page Object Classes: ${stats.pageObjects}`);
  console.log(`   - Page Methods: ${stats.methods}`);
  console.log(`   - Test Data Exports: ${stats.testData}`);
  console.log(`   - Test Scenarios: ${stats.tests}`);
  console.log(`   - Total Chunks: ${allChunks.length}`);
  console.log(`   - BM25 Vocabulary: ${bm25Index.metadata.vocabSize} unique terms (avgDocLen: ${bm25Index.metadata.avgDocLength})`);

  return corpus;
}

if (require.main === module) {
  buildCodeCorpus();
}

module.exports = { buildCodeCorpus };
