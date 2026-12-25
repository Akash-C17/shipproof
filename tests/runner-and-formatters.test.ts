import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatJson, formatMarkdown, formatPretty, formatSarif } from '../src/formatters.js';
import { runShipProof } from '../src/runner.js';

const tempDirs: string[] = [];

function createCleanProject(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shipproof-runner-'));
  tempDirs.push(dir);

  mkdirSync(join(dir, 'dist'), { recursive: true });
  mkdirSync(join(dir, '.github/workflows'), { recursive: true });
  mkdirSync(join(dir, 'tests'), { recursive: true });

  writeFileSync(join(dir, 'dist/index.js'), 'export const ok = true;\n');
  writeFileSync(join(dir, '.github/workflows/ci.yml'), 'name: CI\n');
  writeFileSync(join(dir, 'tests/app.test.ts'), 'export {};\n');
  writeFileSync(join(dir, 'LICENSE'), 'MIT License\n');
  writeFileSync(join(dir, 'CHANGELOG.md'), '## 1.0.0\n- Initial release\n');
  writeFileSync(
    join(dir, 'README.md'),
    '# Clean Fixture\n\nThis repository contains valid manifest, docs, tests, workflow, and clean git history for testing.\n',
  );
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({
      name: '@mohmad-dev/clean-fixture',
      version: '1.0.0',
      description: 'Clean fixture project for ShipProof verification',
      license: 'MIT',
      repository: 'https://github.com/mohmad-dev/clean-fixture',
      main: './dist/index.js',
    }),
  );

  execFileSync('git', ['init', '-b', 'main'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['add', '.'], { cwd: dir });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir });

  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('runShipProof and formatters', () => {
  it('produces deterministic SHA-256 receiptHash across timestamps and formats outputs', () => {
    const dir = createCleanProject();
    const r1 = runShipProof(dir, { timestamp: '2026-12-24T10:00:00.000Z' });
    const r2 = runShipProof(dir, { timestamp: '2026-12-24T12:00:00.000Z' });

    expect(r1.passed).toBe(true);
    expect(r1.summary.errors).toBe(0);
    expect(r1.summary.warnings).toBe(0);
    expect(r1.receiptHash).toMatch(/^[a-f0-9]{64}$/);
    expect(r1.receiptHash).toBe(r2.receiptHash);

    const pretty = formatPretty(r1);
    expect(pretty).toContain('ShipProof v1.0.0 — PASS');
    expect(pretty).toContain(`sha256:${r1.receiptHash}`);

    const parsedJson = JSON.parse(formatJson(r1)) as typeof r1;
    expect(parsedJson.receiptHash).toBe(r1.receiptHash);

    const md = formatMarkdown(r1);
    expect(md).toContain('## ShipProof Release Receipt — PASS');

    const sarif = JSON.parse(formatSarif(r1)) as { version: string; runs: Array<{ tool: { driver: { name: string } } }> };
    expect(sarif.version).toBe('2.1.0');
    expect(sarif.runs[0]?.tool.driver.name).toBe('ShipProof');
  });

  it('executes verification commands and fails receipt when a command fails', () => {
    const dir = createCleanProject();
    const passReceipt = runShipProof(dir, {
      commands: ['node -e "process.exit(0)"'],
    });
    expect(passReceipt.passed).toBe(true);
    expect(passReceipt.summary.commandsRun).toBe(1);
    expect(passReceipt.summary.commandsFailed).toBe(0);

    const failReceipt = runShipProof(dir, {
      commands: ['node -e "process.exit(2)"'],
    });
    expect(failReceipt.passed).toBe(false);
    expect(failReceipt.summary.commandsFailed).toBe(1);
    expect(failReceipt.commands[0]?.exitCode).toBe(2);
  });

  it('respects strict mode and skip options', () => {
    const dir = createCleanProject();
    rmSync(join(dir, '.github'), { recursive: true, force: true });
    execFileSync('git', ['add', '-A'], { cwd: dir });
    execFileSync('git', ['commit', '-m', 'remove ci'], { cwd: dir });

    const nonStrict = runShipProof(dir, { strict: false });
    expect(nonStrict.passed).toBe(true);
    expect(nonStrict.summary.warnings).toBe(1);

    const strictRun = runShipProof(dir, { strict: true });
    expect(strictRun.passed).toBe(false);

    const skippedCi = runShipProof(dir, { strict: true, skip: ['ci'] });
    expect(skippedCi.passed).toBe(true);
    expect(skippedCi.summary.checksRun).not.toContain('ci');
  });
});
