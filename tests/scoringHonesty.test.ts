import { expect, test } from 'vitest';
import { scoreRuns } from '../src/score.js';
import type { FactStatus, OptLevel, RunRecord } from '../src/types.js';

const meta = {
  environmentDigest: 'd',
  rea: { version: 'v', digest: 'r' },
  seed: 1,
  repeats: 1,
  optLevels: ['-O0', '-O2'] as OptLevel[],
};

function rec(
  bundle: string,
  optLevel: OptLevel,
  statuses: FactStatus[],
  repeat = 0,
): RunRecord {
  return {
    spec: { sample: 's', bundle, lane: 'L1', repeat, optLevel },
    status: 'ran',
    facts: statuses.map((status, index) => ({ factId: `f${index}`, status })),
    metrics: { wallMs: 1, toolCalls: 1, resultBytes: 1 },
    environmentDigest: 'd',
    rea: { version: 'v', digest: 'r' },
  };
}

test('all budget-exhausted is not maximum resistance', () => {
  const row = scoreRuns(
    [rec('minimal', '-O2', ['budget_exhausted', 'budget_exhausted'])],
    meta,
  ).rows[0];
  expect(row.examinedRate).toBe(0);
  expect(row.coverage).toBeNull();
  expect(row.resistance).toBeNull();
  expect(row.flags).toContain('INCONCLUSIVE');
});

test('mostly budget-exhausted is inconclusive, not a win', () => {
  const row = scoreRuns(
    [
      rec('minimal', '-O2', [
        'recovered',
        'budget_exhausted',
        'budget_exhausted',
        'budget_exhausted',
        'budget_exhausted',
        'budget_exhausted',
        'budget_exhausted',
        'budget_exhausted',
        'budget_exhausted',
        'budget_exhausted',
      ]),
    ],
    meta,
  ).rows[0];
  expect(row.coverage).toBeCloseTo(1);
  expect(row.examinedRate).toBeCloseTo(0.1);
  expect(row.flags).toContain('INCONCLUSIVE');
});

test('a single run carries no stability evidence', () => {
  const row = scoreRuns([rec('minimal', '-O2', ['recovered'])], meta).rows[0];
  expect(row.stability).toBeNull();
});

test('rows are reported per optimization level', () => {
  const card = scoreRuns(
    [rec('minimal', '-O0', ['recovered']), rec('minimal', '-O2', ['missing'])],
    meta,
  );
  expect(card.rows.map((row) => row.optLevel)).toEqual(['-O0', '-O2']);
});

test('deltas are relative to the same-optimization baseline', () => {
  const card = scoreRuns(
    [
      rec('baseline', '-O2', ['recovered', 'recovered']),
      rec('minimal', '-O2', ['recovered', 'missing']),
    ],
    meta,
  );
  const baseline = card.rows.find((row) => row.bundle === 'baseline');
  const strip = card.rows.find((row) => row.bundle === 'minimal');
  expect(baseline?.coverage).toBeCloseTo(1);
  expect(strip?.coverage).toBeCloseTo(0.5);
  expect(strip?.coverageDelta).toBeCloseTo(-0.5);
  expect(strip?.resistanceDelta).toBeCloseTo(0.5);
});

test('the scorecard records seed, repeats and budgets', () => {
  const card = scoreRuns([rec('minimal', '-O2', ['recovered'])], meta);
  expect(card.meta.seed).toBe(1);
  expect(card.meta.repeats).toBe(1);
  expect(card.meta.optLevels).toEqual(['-O0', '-O2']);
});
