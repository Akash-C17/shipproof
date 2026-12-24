#!/usr/bin/env node
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createDefaultConfig } from './config.js';
import { formatReceipt } from './formatters.js';
import { runShipProof, SHIPPROOF_VERSION } from './runner.js';
import type { CheckName, OutputFormat } from './types.js';

const VALID_CHECKS = new Set<CheckName>(['git', 'manifest', 'docs', 'security', 'ci']);
const VALID_FORMATS = new Set<OutputFormat>(['pretty', 'json', 'markdown', 'sarif']);

function printHelp(): void {
  console.log(`shipproof v${SHIPPROOF_VERSION} — Pre-ship release readiness gate & verifiable receipt generator

Usage:
  shipproof check [dir] [options]   Audit a repository and print a release receipt (default command)
  shipproof init [dir]              Create a default shipproof.config.json in [dir]

Options:
  -f, --format <type>   Output format: pretty | json | markdown | sarif (default: pretty)
  -o, --output <file>   Write formatted receipt to a file
  -c, --config <file>   Path to config file (default: shipproof.config.json)
  --strict              Fail on warnings as well as errors
  --allow-dirty         Treat uncommitted git changes as warnings instead of errors
  --skip <checks>       Comma-separated checks to skip (git,manifest,docs,security,ci)
  --run <command>       Verification command to execute (repeatable)
  -v, --version         Show ShipProof version
  -h, --help            Show this help message
`);
}

interface ParsedCli {
  command: 'check' | 'init' | 'help' | 'version';
  targetDir: string;
  format: OutputFormat;
  output?: string;
  configPath?: string;
  strict?: boolean;
  allowDirty?: boolean;
  skip: CheckName[];
  commands: string[];
  error?: string;
}

function parseArgs(argv: string[]): ParsedCli {
  const result: ParsedCli = {
    command: 'check',
    targetDir: '.',
    format: 'pretty',
    skip: [],
    commands: [],
  };

  const positionals: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg) continue;

    if (arg === '-h' || arg === '--help') {
      result.command = 'help';
      return result;
    }
    if (arg === '-v' || arg === '--version') {
      result.command = 'version';
      return result;
    }
    if (arg === '--strict') {
      result.strict = true;
      continue;
    }
    if (arg === '--allow-dirty') {
      result.allowDirty = true;
      continue;
    }
    if (arg === '-f' || arg === '--format') {
      const val = argv[++i];
      if (!val || !VALID_FORMATS.has(val as OutputFormat)) {
        result.error = `Invalid format "${val ?? ''}". Expected pretty, json, markdown, or sarif.`;
        return result;
      }
      result.format = val as OutputFormat;
      continue;
    }
    if (arg === '-o' || arg === '--output') {
      const val = argv[++i];
      if (!val) {
        result.error = 'Missing file path after --output.';
        return result;
      }
      result.output = val;
      continue;
    }
    if (arg === '-c' || arg === '--config') {
      const val = argv[++i];
      if (!val) {
        result.error = 'Missing file path after --config.';
        return result;
      }
      result.configPath = val;
      continue;
    }
    if (arg === '--skip') {
      const val = argv[++i];
      if (!val) {
        result.error = 'Missing check names after --skip.';
        return result;
      }
      for (const part of val.split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!VALID_CHECKS.has(part as CheckName)) {
          result.error = `Unknown check "${part}" in --skip. Valid: git, manifest, docs, security, ci.`;
          return result;
        }
        result.skip.push(part as CheckName);
      }
      continue;
    }
    if (arg === '--run') {
      const val = argv[++i];
      if (!val) {
        result.error = 'Missing command string after --run.';
        return result;
      }
      result.commands.push(val);
      continue;
    }
    if (arg.startsWith('-')) {
      result.error = `Unknown option: ${arg}`;
      return result;
    }

    positionals.push(arg);
  }

  const first = positionals[0];
  if (first === 'init' || first === 'check') {
    result.command = first;
    if (positionals[1]) {
      result.targetDir = positionals[1];
    }
  } else if (first) {
    result.targetDir = first;
  }

  return result;
}

function main(): void {
  const parsed = parseArgs(process.argv.slice(2));

  if (parsed.error) {
    console.error(`Error: ${parsed.error}`);
    process.exitCode = 1;
    return;
  }

  if (parsed.command === 'help') {
    printHelp();
    return;
  }

  if (parsed.command === 'version') {
    console.log(SHIPPROOF_VERSION);
    return;
  }

  const targetRoot = resolve(parsed.targetDir);

  if (parsed.command === 'init') {
    if (!existsSync(targetRoot)) {
      mkdirSync(targetRoot, { recursive: true });
    }
    const configFile = join(targetRoot, 'shipproof.config.json');
    if (existsSync(configFile)) {
      console.error(`Config already exists at ${configFile}`);
      process.exitCode = 1;
      return;
    }
    writeFileSync(configFile, `${JSON.stringify(createDefaultConfig(), null, 2)}\n`, 'utf8');
    console.log(`Created ${configFile}`);
    return;
  }

  const receipt = runShipProof(targetRoot, {
    configPath: parsed.configPath,
    strict: parsed.strict,
    allowDirty: parsed.allowDirty,
    skip: parsed.skip.length > 0 ? parsed.skip : undefined,
    commands: parsed.commands.length > 0 ? parsed.commands : undefined,
  });

  const formatted = formatReceipt(receipt, parsed.format);

  if (parsed.output) {
    const outPath = resolve(parsed.output);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${formatted}\n`, 'utf8');
  }

  console.log(formatted);
  if (!receipt.passed) {
    process.exitCode = 1;
  }
}

main();
