import type {
  FactStatus,
  OptLevel,
  RunRecord,
  RunSpec,
  ScoreFlag,
  ScoreMeta,
  ScoreRow,
  Scorecard,
} from './types.js';

const EXCLUDED: FactStatus[] = ['error', 'budget_exhausted', 'unanchored', 'not_applicable'];

interface Totals {
  total: number;
  recovered: number;
  contradicted: number;
  missing: number;
  unanchored: number;
  notApplicable: number;
  budgetExhausted: number;
  errors: number;
  scorable: number;
}

function aggregate(runs: RunRecord[]): Totals {
  const totals: Totals = {
    total: 0,
    recovered: 0,
    contradicted: 0,
    missing: 0,
    unanchored: 0,
    notApplicable: 0,
    budgetExhausted: 0,
    errors: 0,
    scorable: 0,
  };

  for (const run of runs) {
    for (const fact of run.facts) {
      totals.total += 1;
      switch (fact.status) {
        case 'recovered':
          totals.recovered += 1;
          break;
        case 'contradicted':
          totals.contradicted += 1;
          break;
        case 'missing':
          totals.missing += 1;
          break;
        case 'unanchored':
          totals.unanchored += 1;
          break;
        case 'not_applicable':
          totals.notApplicable += 1;
          break;
        case 'budget_exhausted':
          totals.budgetExhausted += 1;
          break;
        case 'error':
          totals.errors += 1;
          break;
      }
      if (!EXCLUDED.includes(fact.status)) totals.scorable += 1;
    }
  }

  return totals;
}

function stability(runs: RunRecord[]): number | null {
  if (runs.length < 2) return null;
  const ids = new Set<string>();
  for (const run of runs) for (const fact of run.facts) ids.add(fact.factId);
  if (ids.size === 0) return null;

  let stable = 0;
  for (const id of ids) {
    const statuses = runs.map((run) => run.facts.find((fact) => fact.factId === id)?.status);
    if (statuses.every((status) => status === statuses[0])) stable += 1;
  }
  return stable / ids.size;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface ScoreInputMeta {
  environmentDigest: string;
  rea: { version: string; digest: string };
  seed?: number;
  repeats?: number;
  optLevels?: OptLevel[];
  budgets?: { maxProcedures: number; maxBytes: number };
}

export function scoreRuns(runs: RunRecord[], input: ScoreInputMeta): Scorecard {
  const meta: ScoreMeta = {
    seed: input.seed ?? 0,
    repeats: input.repeats ?? 1,
    optLevels: input.optLevels ?? ['-O2'],
    budgets: input.budgets ?? { maxProcedures: 0, maxBytes: 0 },
  };

  const groups = new Map<string, { spec: RunSpec; runs: RunRecord[] }>();
  const skipped: { spec: RunSpec; reason: string }[] = [];

  for (const run of runs) {
    if (run.status !== 'ran') {
      skipped.push({
        spec: run.spec,
        reason: run.skipReason ?? (run.status === 'skipped' ? 'skipped' : 'error'),
      });
      continue;
    }
    const key = [
      run.spec.sample,
      run.spec.bundle,
      run.spec.lane,
      run.spec.optLevel,
    ].join('\u0000');
    const group = groups.get(key) ?? { spec: run.spec, runs: [] };
    group.runs.push(run);
    groups.set(key, group);
  }

  const rows: ScoreRow[] = [];
  for (const { spec, runs: groupRuns } of groups.values()) {
    const totals = aggregate(groupRuns);
    const scorable = totals.scorable;

    // Facts a lane could actually judge: not inapplicable, not stopped early.
    const judgeable =
      totals.total - totals.notApplicable - totals.budgetExhausted - totals.errors;
    const anchoringRate =
      judgeable > 0 ? (judgeable - totals.unanchored) / judgeable : null;
    // Examined over every fact the lane could in principle judge. Budget
    // exhaustion and errors lower this, so they can never look like coverage.
    const examinedBase = totals.total - totals.notApplicable;
    const examinedRate = examinedBase > 0 ? scorable / examinedBase : null;

    const hasEvidence = scorable > 0;
    const coverage = hasEvidence ? totals.recovered / scorable : null;
    const risk = hasEvidence ? totals.contradicted / scorable : null;
    const missRate = hasEvidence ? totals.missing / scorable : null;

    const flags: ScoreFlag[] = [];
    if (
      anchoringRate === null ||
      anchoringRate < 0.9 ||
      examinedRate === null ||
      examinedRate < 0.9 ||
      coverage === null
    ) {
      flags.push('INCONCLUSIVE');
    }
    if (risk !== null && risk > 0) flags.push('MISLEADING');

    rows.push({
      sample: spec.sample,
      bundle: spec.bundle,
      lane: spec.lane,
      optLevel: spec.optLevel,
      anchoringRate,
      examinedRate,
      coverage,
      misinferenceRate: risk,
      missRate,
      resistance: coverage === null ? null : 1 - coverage,
      risk,
      coverageDelta: null,
      resistanceDelta: null,
      stability: stability(groupRuns),
      unresolvedFacts: totals.missing + totals.unanchored,
      limitationsCount: groupRuns.reduce(
        (sum, run) => sum + (run.metrics.limitationsCount ?? 0),
        0,
      ),
      metrics: groupRuns.reduce(
        (sum, run) => ({
          wallMs: sum.wallMs + run.metrics.wallMs,
          toolCalls: sum.toolCalls + run.metrics.toolCalls,
          resultBytes: sum.resultBytes + run.metrics.resultBytes,
        }),
        { wallMs: 0, toolCalls: 0, resultBytes: 0 },
      ),
      flags,
      runs: groupRuns.length,
    });
  }

  // Deltas are relative to the same sample/lane/optimization baseline row.
  const baselines = new Map<string, ScoreRow>();
  for (const row of rows) {
    if (row.bundle === 'baseline') {
      baselines.set(`${row.sample}\u0000${row.lane}\u0000${row.optLevel}`, row);
    }
  }
  for (const row of rows) {
    if (row.bundle === 'baseline') continue;
    const baseline = baselines.get(`${row.sample}\u0000${row.lane}\u0000${row.optLevel}`);
    if (!baseline) continue;
    if (row.coverage !== null && baseline.coverage !== null) {
      row.coverageDelta = row.coverage - baseline.coverage;
    }
    if (row.resistance !== null && baseline.resistance !== null) {
      row.resistanceDelta = row.resistance - baseline.resistance;
    }
  }

  rows.sort(
    (a, b) =>
      compare(a.sample, b.sample) ||
      compare(a.bundle, b.bundle) ||
      compare(a.lane, b.lane) ||
      compare(a.optLevel, b.optLevel),
  );
  skipped.sort(
    (a, b) =>
      compare(a.spec.sample, b.spec.sample) ||
      compare(a.spec.bundle, b.spec.bundle) ||
      compare(a.spec.lane, b.spec.lane) ||
      compare(a.spec.optLevel, b.spec.optLevel),
  );

  return {
    environmentDigest: input.environmentDigest,
    rea: input.rea,
    meta,
    rows,
    skipped,
  };
}
