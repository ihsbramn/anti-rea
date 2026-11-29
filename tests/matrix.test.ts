import { expect, test } from 'vitest';
import { expandMatrix } from '../src/matrix.js';

test('expands every combination', () => {
  const runs = expandMatrix({
    samples: ['a', 'b'],
    bundles: ['minimal', 'static-hard'],
    lanes: ['L0a', 'L1', 'L2'],
    repeats: 2,
    optLevels: ['-O2'],
  });
  expect(runs).toHaveLength(2 * 2 * 3 * 2);
});

test('runs are stable-ordered regardless of input order', () => {
  const runs = expandMatrix({
    samples: ['b', 'a'],
    bundles: ['static-hard', 'minimal'],
    lanes: ['L2', 'L0a', 'L1'],
    repeats: 2,
    optLevels: ['-O2', '-O0'],
  });

  expect(runs[0]).toEqual({
    sample: 'a',
    bundle: 'minimal',
    lane: 'L0a',
    optLevel: '-O0',
    repeat: 0,
  });

  const key = (r: (typeof runs)[number]) =>
    [r.sample, r.bundle, r.lane, r.optLevel, String(r.repeat)].join('\u0000');
  expect(runs.map(key)).toEqual([...runs.map(key)].sort());
});
