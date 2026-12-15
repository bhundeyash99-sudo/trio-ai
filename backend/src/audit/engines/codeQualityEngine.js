import { CHECK_STATUS } from '../config/categories.js';

const SOURCE_CODE_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.py', '.java', '.php', '.rb', '.go']);

function isTestFile(relPath = '') {
  return /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[jt]sx?$|^test_.*\.py$|_test\.(py|go)$|Test\.java$/i.test(
    relPath
  );
}

function detectDuplicateBlocks(sourceFiles = []) {
  const seenBlocks = new Map();
  let duplicateHits = 0;
  const examples = [];

  for (const file of sourceFiles) {
    if (isTestFile(file.relPath)) continue;
    const meaningfulLines = file.content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 12 && !l.startsWith('import ') && !l.startsWith('from ') && !l.startsWith('//') && !l.startsWith('#'));

    if (meaningfulLines.length < 10) continue;
    const step = 4;
    for (let i = 0; i <= meaningfulLines.length - 6; i += step) {
      const signature = meaningfulLines.slice(i, i + 6).join('\n');
      const prev = seenBlocks.get(signature);
      if (prev && prev !== file.relPath) {
        duplicateHits++;
        if (examples.length < 5) {
          examples.push(`${file.relPath} duplicates logic from ${prev}`);
        }
        break;
      } else if (!prev) {
        seenBlocks.set(signature, file.relPath);
      }
    }
  }

  return { duplicateHits, examples };
}

export async function runCodeQualityEngine(context) {
  const repo = context.artifacts?.repoSummary;
  if (!repo || !repo.files?.length) {
    return {
      checks: [
        {
          testId: 'CODE-NO-SOURCE',
          canonicalKey: 'code-source-unavailable',
          category: 'CODE_QUALITY',
          name: 'Source Code Architecture Analysis',
          severity: 'Medium',
          weight: 2,
          status: CHECK_STATUS.NOT_TESTED,
          evidence: 'Source code repository not provided in this audit mode.'
        }
      ]
    };
  }

  const files = repo.files;
  const sourceFiles = files.filter((f) => SOURCE_CODE_EXTS.has(f.ext) && !isTestFile(f.relPath));
  const testFiles = files.filter((f) => isTestFile(f.relPath));

  const largeFiles = sourceFiles.filter((f) => f.lines > 600).map((f) => ({ path: f.relPath, lines: f.lines }));
  const emptyCatchFiles = sourceFiles
    .filter((f) => /catch\s*(\([^)]*\))?\s*\{\s*\}/.test(f.content))
    .map((f) => f.relPath);

  const dupAnalysis = detectDuplicateBlocks(sourceFiles);
  const hasReadme = files.some((f) => /^readme(\.[a-z]+)?$/i.test(f.relPath.split('/').pop()));
  const hasGitignoreEnv = files.some(
    (f) => f.relPath === '.gitignore' && /\.env/i.test(f.content)
  );
  const hasLintOrTypes = files.some((f) =>
    /tsconfig\.json$|eslint\.config\.|\.eslintrc|pyproject\.toml$/i.test(f.relPath)
  );
  const hasModularFolders = files.some((f) =>
    /(routes|controllers|services|components|engines|utils|modules|src)\//i.test(f.relPath)
  );

  // Testing quality heuristic: require actual assertions, not empty/trivial test files
  const testsWithAssertions = testFiles.filter((f) =>
    /\b(assert\.|expect\(|assertEqual|assertTrue|should\.|@Test)\b/.test(f.content)
  );
  const hasCiAutomation = files.some((f) =>
    /\.github\/workflows\/.*\.ya?ml$|\.gitlab-ci\.yml$/i.test(f.relPath)
  );

  const pkgScripts = (repo.manifests?.packageJsons || []).flatMap((p) =>
    Object.keys(p.pkg?.scripts || {})
  );
  const hasTestScript =
    pkgScripts.includes('test') &&
    !(repo.manifests?.packageJsons || []).every((p) =>
      String(p.pkg?.scripts?.test || '').includes('no test specified')
    );

  const checks = [];

  if (context.categorySet.has('CODE_QUALITY')) {
    checks.push(
      {
        testId: 'CODE-STRUCTURE',
        canonicalKey: 'code-modular-structure',
        category: 'CODE_QUALITY',
        name: 'Modular Directory & Separation of Concerns',
        description: 'Checks for organized module boundaries (routes/services/components/utils).',
        severity: 'Medium',
        weight: 3,
        status: hasModularFolders ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
        evidence: { sourceFileCount: sourceFiles.length, hasModularFolders },
        remediation: hasModularFolders
          ? ''
          : 'Organize code into clear domain directories (routes, services, components, utilities).'
      },
      {
        testId: 'CODE-COMPLEXITY',
        canonicalKey: 'code-file-size-complexity',
        category: 'CODE_QUALITY',
        name: 'Component & Module Size Discipline',
        description: 'Flags oversized monolithic source files (>600 lines) hurting maintainability.',
        severity: 'Medium',
        weight: 3,
        status:
          largeFiles.length === 0
            ? CHECK_STATUS.PASS
            : largeFiles.length <= 2
              ? CHECK_STATUS.WARNING
              : CHECK_STATUS.FAIL,
        evidence: { oversizedFiles: largeFiles },
        remediation:
          largeFiles.length > 0
            ? `Split large modules into cohesive helpers: ${largeFiles.map((f) => `${f.path} (${f.lines} LOC)`).join(', ')}`
            : ''
      },
      {
        testId: 'CODE-DUPLICATION',
        canonicalKey: 'code-duplication',
        category: 'CODE_QUALITY',
        name: 'Low Logic Duplication Across Modules',
        description: 'Detects multi-line duplicated implementation blocks across separate files.',
        severity: 'Medium',
        weight: 3,
        status:
          dupAnalysis.duplicateHits === 0
            ? CHECK_STATUS.PASS
            : dupAnalysis.duplicateHits <= 2
              ? CHECK_STATUS.WARNING
              : CHECK_STATUS.FAIL,
        evidence: dupAnalysis,
        remediation:
          dupAnalysis.duplicateHits > 0
            ? `Extract shared helpers for duplicated logic: ${dupAnalysis.examples.join('; ')}`
            : ''
      },
      {
        testId: 'CODE-ERROR-HANDLING',
        canonicalKey: 'code-empty-catch',
        category: 'CODE_QUALITY',
        name: 'Error Handling Hygiene',
        description: 'Detects empty catch blocks that silently swallow runtime exceptions.',
        severity: 'Medium',
        weight: 2,
        status: emptyCatchFiles.length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
        evidence: { emptyCatchFiles },
        remediation:
          emptyCatchFiles.length > 0
            ? `Log, contextualize, or handle caught errors in: ${emptyCatchFiles.join(', ')}`
            : ''
      },
      {
        testId: 'CODE-LINT-DOCS',
        canonicalKey: 'code-linting-docs-gitignore',
        category: 'CODE_QUALITY',
        name: 'Documentation, Git Hygiene & Static Config',
        description: 'Checks for README documentation, .env gitignore exclusion, and lint/type configs.',
        severity: 'Low',
        weight: 4,
        status:
          hasReadme && hasGitignoreEnv && hasLintOrTypes
            ? CHECK_STATUS.PASS
            : hasReadme || hasGitignoreEnv
              ? CHECK_STATUS.WARNING
              : CHECK_STATUS.FAIL,
        evidence: { hasReadme, hasGitignoreEnv, hasLintOrTypes },
        remediation:
          hasReadme && hasGitignoreEnv && hasLintOrTypes
            ? ''
            : 'Ensure README.md exists, .env patterns are gitignored, and ESLint/TypeScript/static checks are configured.'
      }
    );
  }

  if (context.categorySet.has('TESTING_QA')) {
    checks.push(
      {
        testId: 'QA-AUTOMATED-TESTS',
        canonicalKey: 'qa-assertion-backed-tests',
        category: 'TESTING_QA',
        name: 'Assertion-Backed Automated Test Suite',
        description: 'Verifies automated tests exist with meaningful behavioral assertions.',
        severity: 'High',
        weight: 5,
        status:
          testsWithAssertions.length >= 2 && (hasTestScript || testFiles.some((f) => f.ext === '.py' || f.ext === '.java' || f.ext === '.php'))
            ? CHECK_STATUS.PASS
            : testFiles.length > 0
              ? CHECK_STATUS.WARNING
              : CHECK_STATUS.FAIL,
        evidence: {
          testFilesCount: testFiles.length,
          assertionBackedCount: testsWithAssertions.length,
          hasTestScript
        },
        remediation:
          testsWithAssertions.length >= 2
            ? ''
            : 'Add automated unit, API integration, and regression tests verifying expected assertions and failure paths.'
      },
      {
        testId: 'QA-CRITICAL-JOURNEYS',
        canonicalKey: 'qa-integration-security-tests',
        category: 'TESTING_QA',
        name: 'API & Security Regression Coverage',
        description: 'Checks for API/integration or auth/validation tests in the test suite.',
        severity: 'Medium',
        weight: 3,
        status: testFiles.some((f) => /auth|security|api|integration|e2e|route/i.test(f.relPath + f.content))
          ? CHECK_STATUS.PASS
          : testFiles.length > 0
            ? CHECK_STATUS.WARNING
            : CHECK_STATUS.FAIL,
        evidence: { testFiles: testFiles.map((f) => f.relPath) },
        remediation: 'Include integration tests covering authentication, input validation, and error handling.'
      },
      {
        testId: 'QA-CI-AUTOMATION',
        canonicalKey: 'qa-ci-pipeline',
        category: 'TESTING_QA',
        name: 'CI Test Automation Configuration',
        description: 'Detects CI workflow pipelines (e.g. GitHub Actions / GitLab CI) for automated checks.',
        severity: 'Low',
        weight: 2,
        status: hasCiAutomation ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
        evidence: { hasCiAutomation },
        remediation: hasCiAutomation ? '' : 'Add a CI workflow (.github/workflows/ci.yml) to run tests and builds automatically.'
      }
    );
  }

  return { checks };
}
