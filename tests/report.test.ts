import { expect, test } from 'vitest';
import { renderJson, renderMarkdown } from '../src/report.js';
import { scoreRuns } from '../src/score.js';
import type { FactStatus, RunRecord } from '../src/types.js';

const meta = { environmentDigest: 'sha256:env', rea: { version: 'v', digest: 'r' } };

function rec(sample: string, bundle: string, statuses: FactStatus[]): RunRecord {
  return {
    spec: { sample, bundle, lane: 'L1', repeat: 0, optLevel: '-O2' },
    status: 'ran',
    facts: statuses.map((status, index) => ({ factId: `f${index}`, status })),
    metrics: { wallMs: 1, toolCalls: 1, resultBytes: 1, limitationsCount: 0 },
    environmentDigest: meta.environmentDigest,
    rea: meta.rea,
  };
}

const card = scoreRuns(
  [rec('s2', 'b', ['recovered']), rec('s1', 'b', ['missing'])],
  meta,
);

test('json output is byte-identical for the same input and ends with a newline', () => {
  const first = renderJson(card);
  const second = renderJson(scoreRuns([rec('s2', 'b', ['recovered']), rec('s1', 'b', ['missing'])], meta));
  expect(first).toBe(second);
  expect(first.endsWith('\n')).toBe(true);
});

test('markdown rows are sorted by sample, bundle and lane', () => {
  const markdown = renderMarkdown(card);
  expect(markdown.indexOf('s1')).toBeLessThan(markdown.indexOf('s2'));
});
