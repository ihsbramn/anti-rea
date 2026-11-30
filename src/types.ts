/** Shared vocabulary for AntiRea. Every module imports these and never redeclares them. */

export type LaneId = 'L0a' | 'L0b' | 'L1' | 'L2' | 'L2b';

export type FactStatus =
  | 'recovered'
  | 'contradicted'
  | 'missing'
  | 'unanchored'
  | 'budget_exhausted'
  | 'error'
  | 'not_applicable';

export type CheckerType =
  | 'constant-in-anchored-scope'
  | 'literal-near-anchor'
  | 'structural-fact';

export interface Checker {
  type: CheckerType;
  /** Character window used by `literal-near-anchor`. */
  window?: number;
}

export type FactKind = 'constant' | 'string' | 'export' | 'note' | 'hardening';

export type AnchorScope = 'function' | 'window' | 'file';

export interface Fact {
  id: string;
  kind: FactKind;
  value: string;
  /** Anchor string compiled into the fact's function. Structural facts may omit it. */
  anchor?: string;
  anchor_scope: AnchorScope;
  checker: Checker;
  /** Lanes this fact is scorable on. Defaults to all lanes that can read text. */
  lanes?: LaneId[];
}

export type Decoy = Fact;

export interface Manifest {
  sample: string;
  source_sha256: string;
  build: { compiler: string; flags: string[]; platform: string };
  oracle: { cmd: string[]; expect: string };
  facts: Fact[];
  decoys: Decoy[];
}

export type OptLevel = '-O0' | '-O2';

export interface RunSpec {
  sample: string;
  bundle: string;
  lane: LaneId;
  repeat: number;
  optLevel: OptLevel;
}

/** Evidence collected for one artifact on one lane. */
export interface Corpus {
  /** Role anchor -> concatenated pseudocode/strings of the scopes citing it. */
  anchorScopes: Map<string, string>;
  /** Concatenated structured output for structural (anchor-less) facts. */
  fileText: string;
  collectedBytes: number;
  exhausted: boolean;
  /** Facts this lane cannot judge (e.g. text facts on the structural lane). */
  notApplicable?: Set<string>;
  /** Evidence `limitations` entries REA declared while collecting. */
  limitationsCount?: number;
}

export interface FactResult {
  factId: string;
  status: FactStatus;
  detail?: string;
}

export interface RunRecord {
  spec: RunSpec;
  status: 'ran' | 'skipped' | 'errored';
  skipReason?: string;
  facts: FactResult[];
  metrics: {
    wallMs: number;
    toolCalls: number;
    resultBytes: number;
    limitationsCount?: number;
  };
  environmentDigest: string;
  rea: { version: string; digest: string };
}

export type ScoreFlag = 'MISLEADING' | 'INCONCLUSIVE';

export interface ScoreMeta {
  seed: number;
  repeats: number;
  optLevels: OptLevel[];
  budgets: { maxProcedures: number; maxBytes: number };
}

export interface ScoreRow {
  sample: string;
  bundle: string;
  lane: LaneId;
  optLevel: OptLevel;
  anchoringRate: number | null;
  /** Examined facts / judgeable facts; low values make a row inconclusive. */
  examinedRate: number | null;
  coverage: number | null;
  misinferenceRate: number | null;
  missRate: number | null;
  resistance: number | null;
  risk: number | null;
  /** Coverage change against the same sample/lane/optimization baseline. */
  coverageDelta: number | null;
  resistanceDelta: number | null;
  stability: number | null;
  unresolvedFacts: number;
  limitationsCount: number;
  metrics: { wallMs: number; toolCalls: number; resultBytes: number };
  flags: ScoreFlag[];
  runs: number;
}

export interface Scorecard {
  environmentDigest: string;
  rea: { version: string; digest: string };
  meta: ScoreMeta;
  rows: ScoreRow[];
  skipped: { spec: RunSpec; reason: string }[];
}
