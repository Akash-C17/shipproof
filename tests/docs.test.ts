import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDocs } from '../src/checks/docs.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shipproof-docs-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('checkDocs', () => {
  it('flags missing README.md and LICENSE', () => {
    const dir = createTempDir();
    const findings = checkDocs(dir);
    const ids = findings.map((f) => f.id);
    expect(ids).toContain('docs.missing-readme');
    expect(ids).toContain('docs.missing-license');
  });

  it('flags unresolved placeholders in README.md with exact line numbers', () => {
    const dir = createTempDir();
    writeFileSync(join(dir, 'LICENSE'), 'MIT License\n');
    writeFileSync(
      join(dir, 'README.md'),
      [
        '# Demo Tool',
        '',
        'Install via npm or check https://github.com/YOUR_USERNAME/demo',
        'Test count: [REPLACE_AFTER_PUBLISH: count]',
        'More documentation coming soon so this README exceeds one hundred characters cleanly.',
      ].join('\n'),
    );

    const findings = checkDocs(dir);
    const placeholderFindings = findings.filter((f) => f.id === 'docs.unresolved-placeholder');
    expect(placeholderFindings).toHaveLength(2);
    expect(placeholderFindings[0]?.line).toBe(3);
    expect(placeholderFindings[1]?.line).toBe(4);
  });

  it('warns when CHANGELOG.md is missing or empty', () => {
    const dir = createTempDir();
    writeFileSync(join(dir, 'LICENSE'), 'MIT License\n');
    writeFileSync(
      join(dir, 'README.md'),
      '# Clean Project\n\nComplete documentation explaining installation, CLI flags, API usage, and verification steps.\n',
    );

    const missingFindings = checkDocs(dir, { projectVersion: '1.0.0' });
    expect(missingFindings).toHaveLength(1);
    expect(missingFindings[0]?.id).toBe('docs.missing-changelog');
    expect(missingFindings[0]?.severity).toBe('warn');
    expect(missingFindings[0]?.message).toContain('CHANGELOG.md');

    writeFileSync(join(dir, 'CHANGELOG.md'), '   \n');
    const emptyFindings = checkDocs(dir, { projectVersion: '1.0.0' });
    expect(emptyFindings).toHaveLength(1);
    expect(emptyFindings[0]?.id).toBe('docs.missing-changelog');
    expect(emptyFindings[0]?.severity).toBe('warn');
  });

  it('warns when CHANGELOG.md exists without the current projectVersion', () => {
    const dir = createTempDir();
    writeFileSync(join(dir, 'LICENSE.md'), 'MIT License\n');
    writeFileSync(
      join(dir, 'README.md'),
      '# Clean Project\n\nComplete documentation explaining installation, CLI flags, API usage, and verification steps.\n',
    );
    writeFileSync(join(dir, 'CHANGELOG.md'), '## 0.9.0\n- Initial beta\n');

    const findings = checkDocs(dir, { projectVersion: '1.0.0' });
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe('docs.changelog-stale');
    expect(findings[0]?.severity).toBe('warn');
  });

  it('passes when README.md, LICENSE, and matching CHANGELOG.md exist', () => {
    const dir = createTempDir();
    writeFileSync(join(dir, 'LICENSE'), 'MIT License\n');
    writeFileSync(
      join(dir, 'README.md'),
      '# Clean Project\n\nComplete documentation explaining installation, CLI flags, API usage, and verification steps.\n',
    );
    writeFileSync(join(dir, 'CHANGELOG.md'), '## 1.0.0\n- Stable release\n');

    const findings = checkDocs(dir, { projectVersion: '1.0.0' });
    expect(findings).toHaveLength(0);
  });
});
