import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkSecurity } from '../src/checks/security.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shipproof-security-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('checkSecurity', () => {
  it('detects secrets and never leaks raw secret values in findings', () => {
    const dir = createTempDir();
    mkdirSync(join(dir, 'src'), { recursive: true });

    const awsSecret = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const ghSecret = ['ghp_', '1234567890abcdef1234567890abcdef1234'].join('');
    const stripeSecret = ['sk_live_', '51H1234567890abcdef1234'].join('');
    const pemHeader = ['-----BEGIN ', 'RSA PRIVATE KEY-----'].join('');

    writeFileSync(
      join(dir, 'src/config.ts'),
      [
        `export const aws = "${awsSecret}";`,
        `export const gh = "${ghSecret}";`,
        `export const stripe = "${stripeSecret}";`,
        `export const key = "${pemHeader}";`,
      ].join('\n'),
    );

    const findings = checkSecurity(dir);
    const ids = findings.map((f) => f.id);
    expect(ids).toContain('security.aws-access-key');
    expect(ids).toContain('security.github-token');
    expect(ids).toContain('security.stripe-live-key');
    expect(ids).toContain('security.private-key');

    for (const f of findings) {
      expect(f.message).not.toContain(awsSecret);
      expect(f.message).not.toContain(ghSecret);
      expect(f.message).not.toContain(stripeSecret);
      expect(f.message).toContain('***');
    }
  });

  it('flags .env and APP_DEBUG=true while allowing .env.example', () => {
    const dir = createTempDir();
    writeFileSync(join(dir, '.env.example'), 'APP_DEBUG=true\nAPI_KEY=\n');
    writeFileSync(join(dir, '.env'), 'APP_DEBUG=true\nSECRET=demo\n');

    const findings = checkSecurity(dir);
    const ids = findings.map((f) => f.id);
    expect(ids).toContain('security.committed-env-file');
    expect(ids).toContain('security.app-debug-enabled');
    expect(findings.every((f) => f.file === '.env')).toBe(true);
  });

  it('warns on leftover debugger statements in src/', () => {
    const dir = createTempDir();
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src/app.ts'), 'export function run() {\n  debugger;\n}\n');

    const findings = checkSecurity(dir);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe('security.debugger-statement');
    expect(findings[0]?.severity).toBe('warn');
    expect(findings[0]?.line).toBe(2);
  });
});
