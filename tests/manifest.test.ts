import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkManifest } from '../src/checks/manifest.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shipproof-manifest-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('checkManifest', () => {
  it('passes on a complete package.json with built dist artifacts', () => {
    const dir = createTempDir();
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(join(dir, 'dist/index.js'), 'export {};\n');
    writeFileSync(join(dir, 'dist/cli.js'), '#!/usr/bin/env node\n');
    writeFileSync(join(dir, 'README.md'), '# Sample\n');
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@mohmad-dev/sample',
        version: '1.2.3',
        description: 'Sample release package for verification',
        license: 'MIT',
        repository: 'https://github.com/mohmad-dev/sample',
        main: './dist/index.js',
        bin: { sample: './dist/cli.js' },
        files: ['dist', 'README.md'],
      }),
    );

    const res = checkManifest(dir);
    expect(res.projectName).toBe('@mohmad-dev/sample');
    expect(res.projectVersion).toBe('1.2.3');
    expect(res.findings).toHaveLength(0);
  });

  it('flags invalid semver and missing non-dist entry targets as errors', () => {
    const dir = createTempDir();
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'broken-pkg',
        version: 'v1.0',
        description: 'Broken manifest fixture',
        license: 'MIT',
        repository: 'https://github.com/mohmad-dev/broken-pkg',
        main: './src/missing.js',
      }),
    );

    const res = checkManifest(dir);
    const ids = res.findings.map((f) => f.id);
    expect(ids).toContain('manifest.package-invalid-version');
    expect(ids).toContain('manifest.package-missing-entry');
    expect(res.findings.every((f) => f.severity === 'error')).toBe(true);
  });

  it('warns when neither package.json nor composer.json exists', () => {
    const dir = createTempDir();
    const res = checkManifest(dir);
    expect(res.findings).toHaveLength(1);
    expect(res.findings[0]?.id).toBe('manifest.missing');
    expect(res.findings[0]?.severity).toBe('warn');
  });

  it('validates composer.json vendor/package naming', () => {
    const dir = createTempDir();
    writeFileSync(
      join(dir, 'composer.json'),
      JSON.stringify({
        name: 'mohmad-dev/laravel-sample',
        description: 'Sample Laravel package for Packagist verification',
        license: 'MIT',
        version: '1.0.0',
      }),
    );

    const res = checkManifest(dir);
    expect(res.projectName).toBe('mohmad-dev/laravel-sample');
    expect(res.projectVersion).toBe('1.0.0');
    expect(res.findings).toHaveLength(0);
  });

  it('flags invalid composer.json name format', () => {
    const dir = createTempDir();
    writeFileSync(
      join(dir, 'composer.json'),
      JSON.stringify({
        name: 'invalid_package_name',
        description: 'Invalid composer name',
        license: 'MIT',
      }),
    );

    const res = checkManifest(dir);
    expect(res.findings.some((f) => f.id === 'manifest.composer-invalid-name' && f.severity === 'error')).toBe(true);
  });
});
