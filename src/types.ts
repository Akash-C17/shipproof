export type Severity = 'error' | 'warn' | 'info';

export type CheckName = 'git' | 'manifest' | 'docs' | 'security' | 'ci';

export type OutputFormat = 'pretty' | 'json' | 'markdown' | 'sarif';

export interface Finding {
  id: string;
  check: CheckName;
  severity: Severity;
  message: string;
  file?: string;
  line?: number;
  fixHint?: string;
}

export interface CommandResult {
  command: string;
  exitCode: number;
  durationMs: number;
  passed: boolean;
  outputSnippet?: string;
}

export interface ShipProofConfig {
  ignore?: string[];
  skip?: CheckName[];
  strict?: boolean;
  allowDirty?: boolean;
  commands?: string[];
  severityOverrides?: Record<string, Severity>;
}

export interface GitStatusInfo {
  isRepo: boolean;
  branch?: string;
  commit?: string;
  dirty?: boolean;
}

export interface ShipProofReceipt {
  tool: string;
  version: string;
  timestamp: string;
  targetDir: string;
  projectName?: string;
  projectVersion?: string;
  git?: {
    branch?: string;
    commit?: string;
    dirty?: boolean;
  };
  passed: boolean;
  summary: {
    errors: number;
    warnings: number;
    infos: number;
    checksRun: CheckName[];
    commandsRun: number;
    commandsFailed: number;
  };
  findings: Finding[];
  commands: CommandResult[];
  receiptHash: string;
}

export interface RunShipProofOptions {
  ignore?: string[];
  skip?: CheckName[];
  strict?: boolean;
  allowDirty?: boolean;
  commands?: string[];
  severityOverrides?: Record<string, Severity>;
  configPath?: string;
  timestamp?: string;
}
