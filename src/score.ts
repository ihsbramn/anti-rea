import type { FactStatus, RunRecord, RunSpec, ScoreFlag, ScoreRow, Scorecard } from './types.js';

const EXCLUDED: FactStatus[] = ['error', 'budget_exhausted', 'unanchored', 'not_applicable'];

interface Totals {
  total: number;
  recovered: number;
  contradicted: number;
  missing: number;
  unanchored: number;
  notApplicable: number;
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
    scorable: 0,
  };

  for (const run of runs) {
    for (const fact of run.facts) {
      totals.total += 1;
      if (fact.status === 'recovered') totals.recovered += 1;
      else if (fact.status === 'contradicted') totals.contradicted += 1;
      else if (fact.status === 'missing') totals.missing += 1;
      else if (fact.status === 'unanchored') totals.unanchored += 1;
      else if (fact.status === 'not_applicable') totals.notApplicable += 1;
      if (!EXCLUDED.includes(fact.status)) totals.scorable += 1;
    }
  }

  return totals;
}

function stability(runs: RunRecord[]): number {
  if (runs.length < 2) return 1;
  const ids = new Set<string>();
  for (const run of runs) for (const fact of run.facts) ids.add(fact.factId);
  if (ids.size === 0) return 1;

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

export function scoreRuns(
  runs: RunRecord[],
  meta: { environmentDigest: string; rea: { version: string; digest: string } },
): Scorecard {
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
    const key = `${run.spec.sample}\u0000${run.spec.bundle}\u0000${run.spec.lane}`;
    const group = groups.get(key) ?? { spec: run.spec, runs: [] };
    group.runs.push(run);
    groups.set(key, group);
  }

  const rows: ScoreRow[] = [];
  for (const { spec, runs: groupRuns } of groups.values()) {
    const totals = aggregate(groupRuns);
    const scorable = totals.scorable;

    const coverage = scorable > 0 ? totals.recovered / scorable : 0;
    const risk = scorable > 0 ? totals.contradicted / scorable : 0;
    const missRate = scorable > 0 ? totals.missing / scorable : 0;

    const anchoringBase = totals.total - totals.notApplicable;
    const anchoringRate = anchoringBase > 0 ? (anchoringBase - totals.unanchored) / anchoringBase : null;

    const flags: ScoreFlag[] = [];
    if (anchoringRate === null || anchoringRate < 0.9) flags.push('INCONCLUSIVE');
    if (risk > 0) flags.push('MISLEADING');

    rows.push({
      sample: spec.sample,
      bundle: spec.bundle,
      lane: spec.lane,
      anchoringRate,
      coverage,
      misinferenceRate: risk,
      missRate,
      unresolvedFacts: totals.missing + totals.unanchored,
      limitationsCount: groupRuns.reduce((sum, run) => sum + (run.metrics.limitationsCount ?? 0), 0),
      stability: stability(groupRuns),
      resistance: 1 - coverage,
      risk,
      flags,
      runs: groupRuns.length,
    });
  }

  rows.sort(
    (a, b) => compare(a.sample, b.sample) || compare(a.bundle, b.bundle) || compare(a.lane, b.lane),
  );
  skipped.sort(
    (a, b) =>
      compare(a.spec.sample, b.spec.sample) ||
      compare(a.spec.bundle, b.spec.bundle) ||
      compare(a.spec.lane, b.spec.lane),
  );

  return { environmentDigest: meta.environmentDigest, rea: meta.rea, rows, skipped };
}
