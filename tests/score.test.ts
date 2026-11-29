import { expect, test } from 'vitest';
import { scoreRuns } from '../src/score.js';
import type { FactStatus, LaneId, RunRecord } from '../src/types.js';

const meta = {
  environmentDigest: 'sha256:env',
  rea: { version: '6.10.1', digest: 'sha256:rea' },
};

function rec(
  sample: string,
  bundle: string,
  lane: LaneId,
  statuses: FactStatus[],
  extra: Partial<RunRecord> = {},
): RunRecord {
  return {
    spec: { sample, bundle, lane, repeat: 0, optLevel: '-O2' },
    status: 'ran',
    facts: statuses.map((status, index) => ({ factId: `f${index}`, status })),
    metrics: { wallMs: 1, toolCalls: 1, resultBytes: 1, limitationsCount: 2 },
    environmentDigest: meta.environmentDigest,
    rea: meta.rea,
    ...extra,
  };
}

const fourFacts: FactStatus[] = ['recovered', 'recovered', 'contradicted', 'missing'];

test('coverage and risk math on a fixed fixture', () => {
  const row = scoreRuns([rec('s', 'b', 'L1', fourFacts)], meta).rows[0];
  expect(row.coverage).toBeCloseTo(0.5);
  expect(row.misinferenceRate).toBeCloseTo(0.25);
  expect(row.missRate).toBeCloseTo(0.25);
  expect(row.resistance).toBeCloseTo(0.5);
  expect(row.risk).toBeCloseTo(0.25);
  expect(row.anchoringRate).toBeCloseTo(1);
  expect(row.limitationsCount).toBe(2);
  expect(row.flags).toContain('MISLEADING');
});

test('unanchored facts are excluded from scorable and lower anchoringRate', () => {
  const row = scoreRuns([rec('s', 'b', 'L1', [...fourFacts, 'unanchored'])], meta).rows[0];
  expect(row.coverage).toBeCloseTo(0.5);
  expect(row.anchoringRate).toBeCloseTo(0.8);
  expect(row.unresolvedFacts).toBe(2);
  expect(row.flags).toContain('INCONCLUSIVE');
});

test('budget_exhausted and error are excluded from scorable', () => {
  const row = scoreRuns(
    [rec('s', 'b', 'L1', [...fourFacts, 'budget_exhausted', 'error'])],
    meta,
  ).rows[0];
  expect(row.coverage).toBeCloseTo(0.5);
});

test('skipped lanes are reported and excluded from scores', () => {
  const card = scoreRuns(
    [
      rec('s', 'b', 'L1', fourFacts),
      rec('s', 'b', 'L2', [], { status: 'skipped', skipReason: 'rizin unavailable' }),
    ],
    meta,
  );
  expect(card.rows.some((row) => row.lane === 'L2')).toBe(false);
  expect(card.skipped).toHaveLength(1);
  expect(card.skipped[0].reason).toBe('rizin unavailable');
});

test('errored runs keep their reason instead of a generic error', () => {
  const card = scoreRuns(
    [rec('s', 'b', 'L1', [], { status: 'errored', skipReason: 'build failed' })],
    meta,
  );
  expect(card.skipped).toEqual([
    { spec: expect.objectContaining({ lane: 'L1' }), reason: 'build failed' },
  ]);
});

test('stability measures per-fact agreement across repeats', () => {
  const stable = scoreRuns(
    [
      rec('s', 'b', 'L1', fourFacts, { spec: { sample: 's', bundle: 'b', lane: 'L1', repeat: 0, optLevel: '-O2' } }),
      rec('s', 'b', 'L1', fourFacts, { spec: { sample: 's', bundle: 'b', lane: 'L1', repeat: 1, optLevel: '-O2' } }),
    ],
    meta,
  ).rows[0];
  expect(stable.stability).toBeCloseTo(1);

  const drifting = scoreRuns(
    [
      rec('s', 'b', 'L1', fourFacts),
      rec('s', 'b', 'L1', ['recovered', 'recovered', 'missing', 'missing'], {
        spec: { sample: 's', bundle: 'b', lane: 'L1', repeat: 1, optLevel: '-O2' },
      }),
    ],
    meta,
  ).rows[0];
  expect(drifting.stability).toBeCloseTo(0.75);
});
