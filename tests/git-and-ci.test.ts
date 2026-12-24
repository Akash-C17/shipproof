import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkCi } from '../src/checks/ci.js';
import { checkGit } from '../src/checks/git.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shipproof-gitci-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('checkGit and checkCi', () => {
  it('handles non-git directories gracefully with info finding', () => {
    const dir = createTempDir();
    const res = checkGit(dir);
    expect(res.git.isRepo).toBe(false);
    expect(res.findings[0]?.id).toBe('git.not-a-repo');
    expect(res.findings[0]?.severity).toBe('info');
  });

  it('flags dirty git working trees as error unless allowDirty is true', () => {
    const dir = createTempDir();
    execFileSync('git', ['init', '-b', 'main'], { cwd: dir });
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    writeFileSync(join(dir, 'README.md'), '# Init\n');
    execFileSync('git', ['add', '.'], { cwd: dir });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: dir });

    const cleanRes = checkGit(dir);
    expect(cleanRes.git.isRepo).toBe(true);
    expect(cleanRes.git.dirty).toBe(false);
    expect(cleanRes.findings).toHaveLength(0);

    writeFileSync(join(dir, 'untracked.txt'), 'dirty\n');

    const dirtyError = checkGit(dir, { allowDirty: false });
    expect(dirtyError.findings[0]?.id).toBe('git.dirty-working-tree');
    expect(dirtyError.findings[0]?.severity).toBe('error');

    const dirtyWarn = checkGit(dir, { allowDirty: true });
    expect(dirtyWarn.findings[0]?.id).toBe('git.dirty-working-tree');
    expect(dirtyWarn.findings[0]?.severity).toBe('warn');
  });

  it('detects GitHub Actions workflows and test files', () => {
    const dir = createTempDir();
    const missing = checkCi(dir);
    expect(missing.map((f) => f.id)).toEqual(['ci.missing-workflow', 'ci.missing-tests']);

    mkdirSync(join(dir, '.github/workflows'), { recursive: true });
    mkdirSync(join(dir, 'tests'), { recursive: true });
    writeFileSync(join(dir, '.github/workflows/ci.yml'), 'name: CI\n');
    writeFileSync(join(dir, 'tests/sample.test.ts'), 'export {};\n');

    const present = checkCi(dir);
    expect(present).toHaveLength(0);
  });
});
