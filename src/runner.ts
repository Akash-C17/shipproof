import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { checkCi } from './checks/ci.js';
import { checkDocs } from './checks/docs.js';
import { checkGit } from './checks/git.js';
import { checkManifest } from './checks/manifest.js';
import { checkSecurity } from './checks/security.js';
import { loadConfig } from './config.js';
import type {
  CheckName,
  CommandResult,
  Finding,
  RunShipProofOptions,
  ShipProofReceipt,
} from './types.js';

export const SHIPPROOF_VERSION = '1.0.0';

const ALL_CHECKS: CheckName[] = ['git', 'manifest', 'docs', 'security', 'ci'];

function truncateSnippet(text: string, maxLen = 400): string | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  if (trimmed.length <= maxLen) return trimmed;
  return `...${trimmed.slice(trimmed.length - maxLen)}`;
}

function runVerificationCommand(command: string, cwd: string): CommandResult {
  const start = Date.now();
  try {
    const stdout = execSync(command, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return {
      command,
      exitCode: 0,
      durationMs: Date.now() - start,
      passed: true,
      outputSnippet: truncateSnippet(stdout),
    };
  } catch (err: unknown) {
    const execErr = err as { status?: number; stdout?: string | Buffer; stderr?: string | Buffer; message?: string };
    const stderr = typeof execErr.stderr === 'string' ? execErr.stderr : execErr.stderr?.toString('utf8') ?? '';
    const stdout = typeof execErr.stdout === 'string' ? execErr.stdout : execErr.stdout?.toString('utf8') ?? '';
    const combined = [stdout, stderr, execErr.message ?? ''].filter(Boolean).join('\n');
    return {
      command,
      exitCode: typeof execErr.status === 'number' ? execErr.status : 1,
      durationMs: Date.now() - start,
      passed: false,
      outputSnippet: truncateSnippet(combined),
    };
  }
}

function computeReceiptHash(payload: Omit<ShipProofReceipt, 'receiptHash' | 'timestamp' | 'targetDir'>): string {
  const canonical = JSON.stringify(payload);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function runShipProof(targetDir = '.', options: RunShipProofOptions = {}): ShipProofReceipt {
  const root = resolve(targetDir);
  const loaded = loadConfig(root, options.configPath);

  const findings: Finding[] = [];
  if (loaded.error) {
    findings.push({
      id: 'config.invalid',
      check: 'manifest',
      severity: 'error',
      message: loaded.error,
      fixHint: 'Fix or remove the ShipProof configuration file.',
    });
  }

  const cfg = loaded.config;
  const ignore = [...(cfg.ignore ?? []), ...(options.ignore ?? [])];
  const skipSet = new Set<CheckName>([...(cfg.skip ?? []), ...(options.skip ?? [])]);
  const strict = options.strict ?? cfg.strict ?? false;
  const allowDirty = options.allowDirty ?? cfg.allowDirty ?? false;
  const commandsToRun = options.commands && options.commands.length > 0 ? options.commands : cfg.commands ?? [];
  const severityOverrides = { ...(cfg.severityOverrides ?? {}), ...(options.severityOverrides ?? {}) };

  const checksRun: CheckName[] = [];
  let gitInfo: ShipProofReceipt['git'];
  let projectName: string | undefined;
  let projectVersion: string | undefined;

  if (!skipSet.has('git')) {
    checksRun.push('git');
    const gitRes = checkGit(root, { allowDirty });
    findings.push(...gitRes.findings);
    if (gitRes.git.isRepo) {
      gitInfo = {
        branch: gitRes.git.branch,
        commit: gitRes.git.commit,
        dirty: gitRes.git.dirty,
      };
    }
  }

  if (!skipSet.has('manifest')) {
    checksRun.push('manifest');
    const manifestRes = checkManifest(root);
    findings.push(...manifestRes.findings);
    projectName = manifestRes.projectName;
    projectVersion = manifestRes.projectVersion;
  }

  if (!skipSet.has('docs')) {
    checksRun.push('docs');
    findings.push(...checkDocs(root, { projectVersion }));
  }

  if (!skipSet.has('security')) {
    checksRun.push('security');
    findings.push(...checkSecurity(root, ignore));
  }

  if (!skipSet.has('ci')) {
    checksRun.push('ci');
    findings.push(...checkCi(root, ignore));
  }

  const normalizedFindings: Finding[] = findings.map((f) => {
    const override = severityOverrides[f.id];
    return override ? { ...f, severity: override } : f;
  });

  const commands: CommandResult[] = [];
  for (const cmd of commandsToRun) {
    commands.push(runVerificationCommand(cmd, root));
  }

  let errors = 0;
  let warnings = 0;
  let infos = 0;
  for (const f of normalizedFindings) {
    if (f.severity === 'error') errors++;
    else if (f.severity === 'warn') warnings++;
    else infos++;
  }

  const commandsFailed = commands.filter((c) => !c.passed).length;
  const passed = errors === 0 && commandsFailed === 0 && (!strict || warnings === 0);

  const summary: ShipProofReceipt['summary'] = {
    errors,
    warnings,
    infos,
    checksRun: checksRun.length > 0 ? checksRun : ALL_CHECKS.filter((c) => !skipSet.has(c)),
    commandsRun: commands.length,
    commandsFailed,
  };

  const hashPayload: Omit<ShipProofReceipt, 'receiptHash' | 'timestamp' | 'targetDir'> = {
    tool: 'shipproof',
    version: SHIPPROOF_VERSION,
    projectName,
    projectVersion,
    git: gitInfo,
    passed,
    summary,
    findings: normalizedFindings,
    commands,
  };

  return {
    tool: 'shipproof',
    version: SHIPPROOF_VERSION,
    timestamp: options.timestamp ?? new Date().toISOString(),
    targetDir: root,
    projectName,
    projectVersion,
    git: gitInfo,
    passed,
    summary,
    findings: normalizedFindings,
    commands,
    receiptHash: computeReceiptHash(hashPayload),
  };
}
