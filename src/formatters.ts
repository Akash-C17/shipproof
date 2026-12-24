import type { Finding, OutputFormat, ShipProofReceipt } from './types.js';

function severityBadge(severity: Finding['severity']): string {
  switch (severity) {
    case 'error':
      return '[ERROR]';
    case 'warn':
      return '[WARN] ';
    case 'info':
      return '[INFO] ';
  }
}

function formatLocation(finding: Finding): string {
  if (!finding.file) return '';
  return finding.line ? `${finding.file}:${finding.line}` : finding.file;
}

export function formatPretty(receipt: ShipProofReceipt): string {
  const lines: string[] = [];
  const status = receipt.passed ? 'PASS' : 'FAIL';
  const pkgLabel = receipt.projectName
    ? `${receipt.projectName}${receipt.projectVersion ? `@${receipt.projectVersion}` : ''}`
    : receipt.targetDir;

  lines.push(`ShipProof v${receipt.version} — ${status}`);
  lines.push(`Target:  ${pkgLabel}`);
  if (receipt.git) {
    lines.push(
      `Git:     ${receipt.git.branch ?? 'unknown'} @ ${receipt.git.commit ?? 'unborn'} (${receipt.git.dirty ? 'dirty' : 'clean'})`,
    );
  }
  lines.push(
    `Summary: ${receipt.summary.errors} error(s), ${receipt.summary.warnings} warning(s), ${receipt.summary.infos} info(s)`,
  );
  lines.push(`Receipt: sha256:${receipt.receiptHash}`);

  if (receipt.findings.length > 0) {
    lines.push('');
    lines.push('Findings:');
    for (const f of receipt.findings) {
      const loc = formatLocation(f);
      lines.push(`  ${severityBadge(f.severity)} ${f.id}${loc ? ` (${loc})` : ''}`);
      lines.push(`           ${f.message}`);
      if (f.fixHint) {
        lines.push(`           Hint: ${f.fixHint}`);
      }
    }
  }

  if (receipt.commands.length > 0) {
    lines.push('');
    lines.push('Commands:');
    for (const cmd of receipt.commands) {
      lines.push(`  ${cmd.passed ? '[PASS]' : '[FAIL]'} ${cmd.command} (${cmd.durationMs}ms, exit ${cmd.exitCode})`);
    }
  }

  return lines.join('\n');
}

export function formatJson(receipt: ShipProofReceipt): string {
  return JSON.stringify(receipt, null, 2);
}

export function formatMarkdown(receipt: ShipProofReceipt): string {
  const lines: string[] = [];
  const status = receipt.passed ? 'PASS' : 'FAIL';
  const pkg = receipt.projectName
    ? `\`${receipt.projectName}${receipt.projectVersion ? `@${receipt.projectVersion}` : ''}\``
    : `\`${receipt.targetDir}\``;

  lines.push(`## ShipProof Release Receipt — ${status}`);
  lines.push('');
  lines.push(`- **Package:** ${pkg}`);
  lines.push(`- **Timestamp:** \`${receipt.timestamp}\``);
  if (receipt.git) {
    lines.push(
      `- **Git:** \`${receipt.git.branch ?? 'unknown'}\` @ \`${receipt.git.commit ?? 'unborn'}\` (${receipt.git.dirty ? 'dirty' : 'clean'})`,
    );
  }
  lines.push(
    `- **Summary:** ${receipt.summary.errors} errors, ${receipt.summary.warnings} warnings, ${receipt.summary.infos} info`,
  );
  lines.push(`- **Receipt Hash:** \`sha256:${receipt.receiptHash}\``);

  if (receipt.findings.length > 0) {
    lines.push('');
    lines.push('### Findings');
    lines.push('');
    lines.push('| Severity | Rule | Location | Message |');
    lines.push('| :--- | :--- | :--- | :--- |');
    for (const f of receipt.findings) {
      const loc = formatLocation(f) || '—';
      const safeMsg = f.message.replace(/\|/g, '\\|');
      lines.push(`| ${f.severity.toUpperCase()} | \`${f.id}\` | \`${loc}\` | ${safeMsg} |`);
    }
  }

  if (receipt.commands.length > 0) {
    lines.push('');
    lines.push('### Verification Commands');
    lines.push('');
    lines.push('| Status | Command | Exit Code | Duration |');
    lines.push('| :--- | :--- | :--- | :--- |');
    for (const c of receipt.commands) {
      lines.push(`| ${c.passed ? 'PASS' : 'FAIL'} | \`${c.command}\` | ${c.exitCode} | ${c.durationMs}ms |`);
    }
  }

  return lines.join('\n');
}

function toSarifLevel(severity: Finding['severity']): 'error' | 'warning' | 'note' {
  switch (severity) {
    case 'error':
      return 'error';
    case 'warn':
      return 'warning';
    case 'info':
      return 'note';
  }
}

export function formatSarif(receipt: ShipProofReceipt): string {
  const rulesMap = new Map<string, { id: string; name: string; shortDescription: { text: string } }>();
  for (const f of receipt.findings) {
    if (!rulesMap.has(f.id)) {
      rulesMap.set(f.id, {
        id: f.id,
        name: f.id,
        shortDescription: { text: f.message },
      });
    }
  }

  const results = receipt.findings.map((f) => {
    const location = f.file
      ? [
          {
            physicalLocation: {
              artifactLocation: { uri: f.file },
              ...(f.line ? { region: { startLine: f.line } } : {}),
            },
          },
        ]
      : undefined;

    return {
      ruleId: f.id,
      level: toSarifLevel(f.severity),
      message: {
        text: f.fixHint ? `${f.message} (${f.fixHint})` : f.message,
      },
      ...(location ? { locations: location } : {}),
    };
  });

  const sarif = {
    $schema: 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/main/sarif-2.1/schema/sarif-schema-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'ShipProof',
            version: receipt.version,
            informationUri: 'https://github.com/mohmad-dev/shipproof',
            rules: Array.from(rulesMap.values()),
          },
        },
        results,
        properties: {
          receiptHash: receipt.receiptHash,
          passed: receipt.passed,
        },
      },
    ],
  };

  return JSON.stringify(sarif, null, 2);
}

export function formatReceipt(receipt: ShipProofReceipt, format: OutputFormat): string {
  switch (format) {
    case 'json':
      return formatJson(receipt);
    case 'markdown':
      return formatMarkdown(receipt);
    case 'sarif':
      return formatSarif(receipt);
    case 'pretty':
    default:
      return formatPretty(receipt);
  }
}
