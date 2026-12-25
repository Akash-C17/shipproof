import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Finding } from '../types.js';

const PLACEHOLDER_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'REPLACE_AFTER_PUBLISH', regex: /\[REPLACE_AFTER_PUBLISH[^\]]*\]/i },
  { label: 'YOUR_USERNAME', regex: /\bYOUR_USERNAME\b/ },
  { label: 'TODO:', regex: /\bTODO:/i },
  { label: 'TBD', regex: /\bTBD\b/ },
];

export function checkDocs(targetDir: string, options: { projectVersion?: string } = {}): Finding[] {
  const findings: Finding[] = [];

  const readmePath = join(targetDir, 'README.md');
  if (!existsSync(readmePath)) {
    findings.push({
      id: 'docs.missing-readme',
      check: 'docs',
      severity: 'error',
      message: 'README.md is missing.',
      fixHint: 'Add a README.md documenting installation, usage, and verification.',
    });
  } else {
    const content = readFileSync(readmePath, 'utf8');
    if (content.trim().length < 100) {
      findings.push({
        id: 'docs.short-readme',
        check: 'docs',
        severity: 'warn',
        file: 'README.md',
        message: `README.md is too short (${content.trim().length} chars; expected >= 100 chars).`,
        fixHint: 'Document installation, quick start, and API/CLI examples in README.md.',
      });
    }

    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      for (const pattern of PLACEHOLDER_PATTERNS) {
        if (pattern.regex.test(line)) {
          findings.push({
            id: 'docs.unresolved-placeholder',
            check: 'docs',
            severity: 'error',
            file: 'README.md',
            line: i + 1,
            message: `Unresolved documentation placeholder (${pattern.label}) found in README.md.`,
            fixHint: 'Replace template placeholders with verified values before release.',
          });
        }
      }
    }
  }

  const hasLicense = existsSync(join(targetDir, 'LICENSE')) || existsSync(join(targetDir, 'LICENSE.md'));
  if (!hasLicense) {
    findings.push({
      id: 'docs.missing-license',
      check: 'docs',
      severity: 'error',
      message: 'LICENSE or LICENSE.md file is missing.',
      fixHint: 'Add an open-source LICENSE file (e.g., MIT).',
    });
  }

  const changelogPath = join(targetDir, 'CHANGELOG.md');
  if (!existsSync(changelogPath)) {
    findings.push({
      id: 'docs.missing-changelog',
      check: 'docs',
      severity: 'warn',
      message: 'CHANGELOG.md is missing.',
      fixHint: 'Add a CHANGELOG.md documenting release notes before shipping.',
    });
  } else {
    const changelog = readFileSync(changelogPath, 'utf8');
    if (changelog.trim().length === 0) {
      findings.push({
        id: 'docs.missing-changelog',
        check: 'docs',
        severity: 'warn',
        file: 'CHANGELOG.md',
        message: 'CHANGELOG.md is empty.',
        fixHint: 'Add release notes to CHANGELOG.md before shipping.',
      });
    } else if (options.projectVersion && !changelog.includes(options.projectVersion)) {
      findings.push({
        id: 'docs.changelog-stale',
        check: 'docs',
        severity: 'warn',
        file: 'CHANGELOG.md',
        message: `CHANGELOG.md does not mention current version ${options.projectVersion}.`,
        fixHint: `Add release notes for ${options.projectVersion} in CHANGELOG.md.`,
      });
    }
  }

  return findings;
}
