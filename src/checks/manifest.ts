import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonSafe } from '../fs-utils.js';
import type { Finding } from '../types.js';

const SEMVER_REGEX = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

interface PackageJsonShape {
  name?: unknown;
  version?: unknown;
  description?: unknown;
  license?: unknown;
  repository?: unknown;
  homepage?: unknown;
  main?: unknown;
  module?: unknown;
  types?: unknown;
  bin?: unknown;
  files?: unknown;
  private?: unknown;
}

interface ComposerJsonShape {
  name?: unknown;
  description?: unknown;
  license?: unknown;
  version?: unknown;
  autoload?: unknown;
}

export interface ManifestCheckResult {
  findings: Finding[];
  projectName?: string;
  projectVersion?: string;
}

function collectEntryTargets(pkg: PackageJsonShape): Array<{ field: string; path: string }> {
  const targets: Array<{ field: string; path: string }> = [];
  if (typeof pkg.main === 'string' && pkg.main.trim()) {
    targets.push({ field: 'main', path: pkg.main });
  }
  if (typeof pkg.module === 'string' && pkg.module.trim()) {
    targets.push({ field: 'module', path: pkg.module });
  }
  if (typeof pkg.types === 'string' && pkg.types.trim()) {
    targets.push({ field: 'types', path: pkg.types });
  }
  if (typeof pkg.bin === 'string' && pkg.bin.trim()) {
    targets.push({ field: 'bin', path: pkg.bin });
  } else if (pkg.bin && typeof pkg.bin === 'object') {
    for (const [binName, binPath] of Object.entries(pkg.bin as Record<string, unknown>)) {
      if (typeof binPath === 'string' && binPath.trim()) {
        targets.push({ field: `bin.${binName}`, path: binPath });
      }
    }
  }
  return targets;
}

export function checkManifest(targetDir: string): ManifestCheckResult {
  const findings: Finding[] = [];
  const pkgPath = join(targetDir, 'package.json');
  const composerPath = join(targetDir, 'composer.json');

  const hasPkg = existsSync(pkgPath);
  const hasComposer = existsSync(composerPath);

  if (!hasPkg && !hasComposer) {
    findings.push({
      id: 'manifest.missing',
      check: 'manifest',
      severity: 'warn',
      message: 'Neither package.json nor composer.json found in target directory.',
      fixHint: 'Add a package manifest before publishing to npm or Packagist.',
    });
    return { findings };
  }

  let projectName: string | undefined;
  let projectVersion: string | undefined;

  if (hasPkg) {
    const { data: pkg, error } = readJsonSafe<PackageJsonShape>(pkgPath);
    if (error || !pkg) {
      findings.push({
        id: 'manifest.package-invalid-json',
        check: 'manifest',
        severity: 'error',
        file: 'package.json',
        message: `package.json could not be parsed: ${error ?? 'empty file'}`,
        fixHint: 'Fix JSON syntax errors in package.json.',
      });
    } else {
      if (typeof pkg.name !== 'string' || !pkg.name.trim()) {
        findings.push({
          id: 'manifest.package-missing-name',
          check: 'manifest',
          severity: 'error',
          file: 'package.json',
          message: 'package.json is missing a valid "name" field.',
          fixHint: 'Set "name" in package.json.',
        });
      } else {
        projectName = pkg.name.trim();
      }

      if (typeof pkg.version !== 'string' || !SEMVER_REGEX.test(pkg.version.trim())) {
        findings.push({
          id: 'manifest.package-invalid-version',
          check: 'manifest',
          severity: 'error',
          file: 'package.json',
          message: `package.json has missing or invalid semver "version": ${String(pkg.version ?? '')}`,
          fixHint: 'Use a valid SemVer string such as "1.0.0".',
        });
      } else {
        projectVersion = pkg.version.trim();
      }

      if (typeof pkg.description !== 'string' || pkg.description.trim().length < 8) {
        findings.push({
          id: 'manifest.package-missing-description',
          check: 'manifest',
          severity: 'warn',
          file: 'package.json',
          message: 'package.json is missing a descriptive "description" field.',
          fixHint: 'Add a concise description for npm and GitHub discovery.',
        });
      }

      if (typeof pkg.license !== 'string' || !pkg.license.trim()) {
        findings.push({
          id: 'manifest.package-missing-license',
          check: 'manifest',
          severity: 'warn',
          file: 'package.json',
          message: 'package.json is missing a "license" field.',
          fixHint: 'Specify an SPDX license identifier such as "MIT".',
        });
      }

      if (!pkg.repository && !pkg.homepage && pkg.private !== true) {
        findings.push({
          id: 'manifest.package-missing-repo',
          check: 'manifest',
          severity: 'warn',
          file: 'package.json',
          message: 'package.json has neither "repository" nor "homepage".',
          fixHint: 'Add repository and homepage URLs for package provenance.',
        });
      }

      const distExists = existsSync(join(targetDir, 'dist'));
      const entryTargets = collectEntryTargets(pkg);
      for (const target of entryTargets) {
        const cleanTarget = target.path.replace(/^\.\//, '');
        if (!existsSync(join(targetDir, cleanTarget))) {
          const pointsToDist = cleanTarget.startsWith('dist/') || cleanTarget === 'dist';
          findings.push({
            id: 'manifest.package-missing-entry',
            check: 'manifest',
            severity: pointsToDist && !distExists ? 'warn' : 'error',
            file: 'package.json',
            message: `package.json "${target.field}" points to "${target.path}", which does not exist on disk.`,
            fixHint: pointsToDist
              ? 'Run your build script (e.g., `npm run build`) before publishing.'
              : `Create "${target.path}" or fix the "${target.field}" path.`,
          });
        }
      }

      if (Array.isArray(pkg.files)) {
        for (const item of pkg.files) {
          if (typeof item !== 'string' || !item.trim()) continue;
          const clean = item.replace(/^\.\//, '').replace(/\/+$/, '');
          if (!clean || clean.includes('*')) continue;
          if (!existsSync(join(targetDir, clean))) {
            const isDist = clean === 'dist' || clean.startsWith('dist/');
            findings.push({
              id: 'manifest.package-missing-file',
              check: 'manifest',
              severity: isDist && !distExists ? 'warn' : 'error',
              file: 'package.json',
              message: `package.json "files" includes "${item}", which does not exist on disk.`,
              fixHint: isDist ? 'Run `npm run build` to generate dist artifacts.' : `Ensure "${item}" exists before packing.`,
            });
          }
        }
      }
    }
  }

  if (hasComposer) {
    const { data: composer, error } = readJsonSafe<ComposerJsonShape>(composerPath);
    if (error || !composer) {
      findings.push({
        id: 'manifest.composer-invalid-json',
        check: 'manifest',
        severity: 'error',
        file: 'composer.json',
        message: `composer.json could not be parsed: ${error ?? 'empty file'}`,
        fixHint: 'Fix JSON syntax errors in composer.json.',
      });
    } else {
      if (typeof composer.name !== 'string' || !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(composer.name.trim())) {
        findings.push({
          id: 'manifest.composer-invalid-name',
          check: 'manifest',
          severity: 'error',
          file: 'composer.json',
          message: 'composer.json must have a valid "vendor/package" name.',
          fixHint: 'Set "name": "vendor/package" in composer.json.',
        });
      } else if (!projectName) {
        projectName = composer.name.trim();
      }

      if (typeof composer.description !== 'string' || composer.description.trim().length < 8) {
        findings.push({
          id: 'manifest.composer-missing-description',
          check: 'manifest',
          severity: 'warn',
          file: 'composer.json',
          message: 'composer.json is missing a descriptive "description" field.',
          fixHint: 'Add a package description for Packagist.',
        });
      }

      if (!composer.license) {
        findings.push({
          id: 'manifest.composer-missing-license',
          check: 'manifest',
          severity: 'warn',
          file: 'composer.json',
          message: 'composer.json is missing a "license" field.',
          fixHint: 'Specify an SPDX license such as "MIT".',
        });
      }

      if (!projectVersion && typeof composer.version === 'string') {
        projectVersion = composer.version.trim();
      }
    }
  }

  return {
    findings,
    projectName,
    projectVersion,
  };
}
