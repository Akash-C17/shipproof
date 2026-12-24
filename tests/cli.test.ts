import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

const tempDirs: string[] = [];
const repoRoot = resolve('.');
const cliEntry = join(repoRoot, 'dist/cli.js');

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shipproof-cli-'));
  tempDirs.push(dir);
  return dir;
}

beforeAll(() => {
  if (!existsSync(cliEntry)) {
    execFileSync('npm', ['run', 'build'], { cwd: repoRoot, shell: true });
  }
});

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('shipproof CLI', () => {
  it('prints version and help', () => {
    const ver = spawnSync(process.execPath, [cliEntry, '--version'], { encoding: 'utf8' });
    expect(ver.status).toBe(0);
    expect(ver.stdout.trim()).toBe('1.0.0');

    const help = spawnSync(process.execPath, [cliEntry, '--help'], { encoding: 'utf8' });
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('shipproof check');
    expect(help.stdout).toContain('--format');
  });

  it('initializes shipproof.config.json via init command', () => {
    const dir = createTempDir();
    const res = spawnSync(process.execPath, [cliEntry, 'init', dir], { encoding: 'utf8' });
    expect(res.status).toBe(0);
    expect(existsSync(join(dir, 'shipproof.config.json'))).toBe(true);
  });

  it('exits 0 on clean fixture and writes --output JSON receipt', () => {
    const dir = createTempDir();
    mkdirSync(join(dir, '.github/workflows'), { recursive: true });
    mkdirSync(join(dir, 'tests'), { recursive: true });
    writeFileSync(join(dir, '.github/workflows/ci.yml'), 'name: CI\n');
    writeFileSync(join(dir, 'tests/unit.test.ts'), 'export {};\n');
    writeFileSync(join(dir, 'LICENSE'), 'MIT License\n');
    writeFileSync(
      join(dir, 'README.md'),
      '# CLI Fixture\n\nComplete README content exceeding one hundred characters for clean ShipProof verification.\n',
    );
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@mohmad-dev/cli-fixture',
        version: '1.0.0',
        description: 'Fixture package for CLI integration check',
        license: 'MIT',
        repository: 'https://github.com/mohmad-dev/cli-fixture',
      }),
    );

    const outPath = join(dir, 'out/receipt.json');
    const res = spawnSync(
      process.execPath,
      [cliEntry, 'check', dir, '--format', 'json', '--output', outPath],
      { encoding: 'utf8' },
    );

    expect(res.status).toBe(0);
    expect(existsSync(outPath)).toBe(true);
    const receipt = JSON.parse(readFileSync(outPath, 'utf8')) as { passed: boolean; receiptHash: string };
    expect(receipt.passed).toBe(true);
    expect(receipt.receiptHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('exits 1 on failing fixture with missing docs and unresolved error', () => {
    const dir = createTempDir();
    writeFileSync(join(dir, '.env'), 'SECRET=123\n');

    const res = spawnSync(process.execPath, [cliEntry, 'check', dir, '--format', 'sarif'], {
      encoding: 'utf8',
    });

    expect(res.status).toBe(1);
    const sarif = JSON.parse(res.stdout) as { version: string; runs: Array<{ results: unknown[] }> };
    expect(sarif.version).toBe('2.1.0');
    expect(sarif.runs[0]?.results.length).toBeGreaterThan(0);
  });
});
