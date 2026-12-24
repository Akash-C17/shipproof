import { walkProjectFiles } from '../fs-utils.js';
import type { Finding } from '../types.js';

function isWorkflowFile(relPath: string): boolean {
  return relPath.startsWith('.github/workflows/') && (relPath.endsWith('.yml') || relPath.endsWith('.yaml'));
}

function isTestFile(relPath: string): boolean {
  if (/(^|\/)(tests|__tests__)\//.test(relPath)) {
    return true;
  }
  return /\.(test|spec)\.[cm]?[jt]sx?$/i.test(relPath) || /Test\.php$/i.test(relPath) || /^test_.*\.py$/i.test(relPath.split('/').pop() ?? '');
}

export function checkCi(targetDir: string, ignorePatterns: string[] = []): Finding[] {
  const findings: Finding[] = [];
  const files = walkProjectFiles(targetDir, ignorePatterns, true);

  const hasWorkflow = files.some((f) => isWorkflowFile(f.relPath));
  if (!hasWorkflow) {
    findings.push({
      id: 'ci.missing-workflow',
      check: 'ci',
      severity: 'warn',
      message: 'No GitHub Actions workflow found under .github/workflows/*.yml.',
      fixHint: 'Add a CI workflow to run tests and build checks automatically.',
    });
  }

  const hasTests = files.some((f) => isTestFile(f.relPath));
  if (!hasTests) {
    findings.push({
      id: 'ci.missing-tests',
      check: 'ci',
      severity: 'warn',
      message: 'No automated test files detected (*.test.*, *.spec.*, tests/, __tests__/).',
      fixHint: 'Add automated unit or integration tests before releasing.',
    });
  }

  return findings;
}
