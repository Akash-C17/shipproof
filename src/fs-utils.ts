import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const DEFAULT_EXCLUDED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'vendor',
  '.next',
  'coverage',
  '.turbo',
  '.cache',
]);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.pdf',
  '.zip',
  '.gz',
  '.tar',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.mp4',
  '.mp3',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.node',
]);

export interface WalkFileEntry {
  absPath: string;
  relPath: string;
  size: number;
}

function normalizePosix(p: string): string {
  return p.replace(/\\/g, '/');
}

function matchesIgnorePattern(relPath: string, ignorePatterns: string[]): boolean {
  const normalized = normalizePosix(relPath);
  for (const rawPattern of ignorePatterns) {
    const pattern = normalizePosix(rawPattern).replace(/^\.?\//, '').replace(/\/+$/, '');
    if (!pattern) continue;
    if (normalized === pattern || normalized.startsWith(`${pattern}/`)) {
      return true;
    }
    if (pattern.startsWith('*.') && normalized.endsWith(pattern.slice(1))) {
      return true;
    }
    if (normalized.split('/').includes(pattern)) {
      return true;
    }
  }
  return false;
}

export function walkProjectFiles(
  rootDir: string,
  ignorePatterns: string[] = [],
  includeIgnoredHidden = false,
): WalkFileEntry[] {
  const root = resolve(rootDir);
  if (!existsSync(root)) return [];

  const results: WalkFileEntry[] = [];

  function visit(currentDir: string): void {
    let entries;
    try {
      entries = readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const absPath = join(currentDir, entry.name);
      const relPath = normalizePosix(relative(root, absPath));

      if (entry.isDirectory()) {
        if (DEFAULT_EXCLUDED_DIRS.has(entry.name)) {
          continue;
        }
        if (matchesIgnorePattern(relPath, ignorePatterns)) {
          continue;
        }
        visit(absPath);
      } else if (entry.isFile()) {
        if (!includeIgnoredHidden && entry.name.startsWith('.DS_Store')) {
          continue;
        }
        if (matchesIgnorePattern(relPath, ignorePatterns)) {
          continue;
        }
        try {
          const st = statSync(absPath);
          results.push({
            absPath,
            relPath,
            size: st.size,
          });
        } catch {
          // ignore unreadable files
        }
      }
    }
  }

  visit(root);
  return results;
}

export function isLikelyBinary(filePath: string, buffer?: Buffer): boolean {
  const lower = filePath.toLowerCase();
  for (const ext of BINARY_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  if (buffer) {
    const len = Math.min(buffer.length, 4096);
    for (let i = 0; i < len; i++) {
      if (buffer[i] === 0) return true;
    }
  }
  return false;
}

export function redactSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) {
    return '***';
  }
  return `${trimmed.slice(0, 4)}***`;
}

export function readJsonSafe<T = Record<string, unknown>>(filePath: string): { data: T | null; error?: string } {
  if (!existsSync(filePath)) {
    return { data: null };
  }
  try {
    const raw = readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as T;
    return { data: parsed };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
