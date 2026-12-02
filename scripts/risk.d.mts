export type Risk = "low" | "medium" | "high";
export type Gate = "auto" | "human";
export type FileStatus = "A" | "M" | "D";

export type FileEntry = {
  readonly status: FileStatus;
  readonly path: string;
};

export type RiskRule = {
  readonly risk: Risk;
  readonly label: string;
  readonly pattern: RegExp;
  readonly when?: readonly FileStatus[];
};

export type Reason = {
  readonly rule: string;
  readonly paths: readonly string[];
  readonly risk: Risk;
};

export type BlastRadius = {
  readonly risk: Risk;
  readonly reasons: readonly Reason[];
  readonly files: readonly string[];
};

export type BlastRadiusReport = BlastRadius & {
  readonly base: string;
  readonly gate: Gate;
  readonly error: string | null;
};

export declare const RULES: readonly RiskRule[];
export declare function ruleFor(file: FileEntry): { readonly risk: Risk; readonly label: string };
export declare function classify(files: readonly (string | FileEntry)[]): BlastRadius;
export declare function autoMergeable(blast: BlastRadius, gate: Gate): boolean;
export declare function renderBlastRadius(blast: BlastRadius, gate: Gate, base?: string): string;
export declare function gateAt(base: string, cwd: string): Gate;
export declare function defaultBase(
  cwd: string,
  env?: Readonly<Record<string, string | undefined>>,
): string;
export declare function resolveBase(requested: string, cwd: string): string | null;
export declare function changed(base: string, cwd: string): FileEntry[];
export declare function blastRadius(requested: string, cwd: string): BlastRadiusReport;
