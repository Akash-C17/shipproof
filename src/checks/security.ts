import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { isLikelyBinary, redactSecret, walkProjectFiles } from '../fs-utils.js';
import type { Finding } from '../types.js';

const MAX_SCAN_FILE_BYTES = 512 * 1024;

const ALLOWED_ENV_NAMES = new Set([
  '.env.example',
  '.env.sample',
  '.env.template',
  '.env.dist',
]);

const SECRET_RULES: Array<{ id: string; label: string; regex: RegExp }> = [
  { id: 'security.aws-access-key', label: 'AWS Access Key ID', regex: /\b(AKIA[0-9A-Z]{16})\b/ },
  { id: 'security.github-token', label: 'GitHub Token', regex: /\b(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { id: 'security.stripe-live-key', label: 'Stripe Live Key', regex: /\b(sk_live_[A-Za-z0-9]{16,})\b/ },
  { id: 'security.slack-token', label: 'Slack Token', regex: /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/ },
  {
    id: 'security.private-key',
    label: 'PEM Private Key',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  },
];

function isSensitiveEnvFile(fileName: string): boolean {
  if (ALLOWED_ENV_NAMES.has(fileName)) return false;
  return fileName === '.env' || fileName.startsWith('.env.');
}

export function checkSecurity(targetDir: string, ignorePatterns: string[] = []): Finding[] {
  const findings: Finding[] = [];
  const files = walkProjectFiles(targetDir, ignorePatterns, true);

  for (const entry of files) {
    const fileName = basename(entry.relPath);

    if (isSensitiveEnvFile(fileName)) {
      findings.push({
        id: 'security.committed-env-file',
        check: 'security',
        severity: 'error',
        file: entry.relPath,
        message: `Sensitive environment file "${entry.relPath}" is present in repository.`,
        fixHint: 'Remove sensitive .env files from version control and keep only .env.example.',
      });
    }

    if (entry.size > MAX_SCAN_FILE_BYTES) {
      continue;
    }

    let buffer: Buffer;
    try {
      buffer = readFileSync(entry.absPath);
    } catch {
      continue;
    }

    if (isLikelyBinary(entry.relPath, buffer)) {
      continue;
    }

    const content = buffer.toString('utf8');
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';

      for (const rule of SECRET_RULES) {
        const match = rule.regex.exec(line);
        if (match) {
          const matchedToken = match[1] ?? match[0];
          findings.push({
            id: rule.id,
            check: 'security',
            severity: 'error',
            file: entry.relPath,
            line: i + 1,
            message: `Potential ${rule.label} detected (${redactSecret(matchedToken)}).`,
            fixHint: 'Move secrets to environment variables or a secret manager and rotate exposed credentials.',
          });
        }
      }

      if (isSensitiveEnvFile(fileName) && /^\s*APP_DEBUG\s*=\s*true\b/i.test(line)) {
        findings.push({
          id: 'security.app-debug-enabled',
          check: 'security',
          severity: 'error',
          file: entry.relPath,
          line: i + 1,
          message: 'APP_DEBUG=true found in non-example environment file.',
          fixHint: 'Set APP_DEBUG=false for production/shipped environments.',
        });
      }

      if (
        (entry.relPath.startsWith('src/') || entry.relPath.includes('/src/')) &&
        /^\s*debugger\s*;?\s*(?:\/\/.*)?$/.test(line)
      ) {
        findings.push({
          id: 'security.debugger-statement',
          check: 'security',
          severity: 'warn',
          file: entry.relPath,
          line: i + 1,
          message: 'Leftover debugger statement found in source code.',
          fixHint: 'Remove debugging breakpoints before release.',
        });
      }
    }
  }

  return findings;
}
