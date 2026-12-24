import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readJsonSafe } from './fs-utils.js';
import type { CheckName, ShipProofConfig } from './types.js';

const CONFIG_FILENAMES = ['shipproof.config.json', '.shipproofrc.json'];
const VALID_CHECKS = new Set<CheckName>(['git', 'manifest', 'docs', 'security', 'ci']);

export function createDefaultConfig(): ShipProofConfig {
  return {
    ignore: ['coverage', 'tmp', '*.log'],
    skip: [],
    strict: false,
    allowDirty: false,
    commands: [],
    severityOverrides: {},
  };
}

export function loadConfig(targetDir: string, explicitPath?: string): { config: ShipProofConfig; configFile?: string; error?: string } {
  const root = resolve(targetDir);

  if (explicitPath) {
    const resolved = resolve(root, explicitPath);
    if (!existsSync(resolved)) {
      return { config: {}, error: `Config file not found: ${explicitPath}` };
    }
    const { data, error } = readJsonSafe<ShipProofConfig>(resolved);
    if (error || !data) {
      return { config: {}, error: `Invalid JSON in config file ${explicitPath}: ${error ?? 'empty'}` };
    }
    return { config: sanitizeConfig(data), configFile: resolved };
  }

  for (const filename of CONFIG_FILENAMES) {
    const candidate = join(root, filename);
    if (existsSync(candidate)) {
      const { data, error } = readJsonSafe<ShipProofConfig>(candidate);
      if (error || !data) {
        return { config: {}, error: `Invalid JSON in ${filename}: ${error ?? 'empty'}` };
      }
      return { config: sanitizeConfig(data), configFile: candidate };
    }
  }

  return { config: {} };
}

function sanitizeConfig(raw: ShipProofConfig): ShipProofConfig {
  const skip = Array.isArray(raw.skip)
    ? raw.skip.filter((item): item is CheckName => VALID_CHECKS.has(item))
    : undefined;

  return {
    ignore: Array.isArray(raw.ignore) ? raw.ignore.filter((v): v is string => typeof v === 'string') : undefined,
    skip,
    strict: typeof raw.strict === 'boolean' ? raw.strict : undefined,
    allowDirty: typeof raw.allowDirty === 'boolean' ? raw.allowDirty : undefined,
    commands: Array.isArray(raw.commands) ? raw.commands.filter((v): v is string => typeof v === 'string') : undefined,
    severityOverrides:
      raw.severityOverrides && typeof raw.severityOverrides === 'object'
        ? raw.severityOverrides
        : undefined,
  };
}
