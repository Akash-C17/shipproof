import { execFileSync } from 'node:child_process';
import type { Finding, GitStatusInfo } from '../types.js';

export interface GitCheckResult {
  findings: Finding[];
  git: GitStatusInfo;
}

function runGit(targetDir: string, args: string[]): { ok: boolean; stdout: string } {
  try {
    const stdout = execFileSync('git', args, {
      cwd: targetDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, stdout: stdout.trim() };
  } catch {
    return { ok: false, stdout: '' };
  }
}

export function checkGit(targetDir: string, options: { allowDirty?: boolean } = {}): GitCheckResult {
  const findings: Finding[] = [];
  const inside = runGit(targetDir, ['rev-parse', '--is-inside-work-tree']);

  if (!inside.ok || inside.stdout !== 'true') {
    findings.push({
      id: 'git.not-a-repo',
      check: 'git',
      severity: 'info',
      message: 'Target directory is not a Git repository.',
      fixHint: 'Initialize Git with `git init -b main` before publishing.',
    });
    return {
      findings,
      git: { isRepo: false },
    };
  }

  const branchRes = runGit(targetDir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const commitRes = runGit(targetDir, ['rev-parse', '--short', 'HEAD']);
  const statusRes = runGit(targetDir, ['status', '--porcelain']);

  const branch = branchRes.ok && branchRes.stdout ? branchRes.stdout : undefined;
  const commit = commitRes.ok && commitRes.stdout ? commitRes.stdout : undefined;
  const dirty = statusRes.ok ? statusRes.stdout.length > 0 : false;

  if (!commit) {
    findings.push({
      id: 'git.no-commits',
      check: 'git',
      severity: 'warn',
      message: 'Git repository has no commits yet (HEAD is unborn).',
      fixHint: 'Create an initial commit before tagging or publishing.',
    });
  }

  if (branch === 'HEAD') {
    findings.push({
      id: 'git.detached-head',
      check: 'git',
      severity: 'warn',
      message: 'Repository is in a detached HEAD state.',
      fixHint: 'Checkout a named branch such as `main` before releasing.',
    });
  }

  if (dirty) {
    const lines = statusRes.stdout.split(/\r?\n/).filter(Boolean);
    findings.push({
      id: 'git.dirty-working-tree',
      check: 'git',
      severity: options.allowDirty ? 'warn' : 'error',
      message: `Working tree has ${lines.length} uncommitted change(s).`,
      fixHint: 'Commit or stash changes, or pass --allow-dirty for pre-commit checks.',
    });
  }

  return {
    findings,
    git: {
      isRepo: true,
      branch,
      commit,
      dirty,
    },
  };
}
