import { expect, test } from 'vitest';
import { evaluateFact } from '../src/check/evaluate.js';
import type { Corpus, Decoy, Fact } from '../src/types.js';

const corpus = (scopes: Record<string, string>, exhausted = false): Corpus => ({
  anchorScopes: new Map(Object.entries(scopes)),
  fileText: '',
  collectedBytes: 0,
  exhausted,
});

const fact = (overrides: Partial<Fact> = {}): Fact => ({
  id: 'f',
  kind: 'constant',
  value: '0x1F3A',
  anchor: 'A',
  anchor_scope: 'function',
  checker: { type: 'constant-in-anchored-scope' },
  ...overrides,
});

const decoy = (overrides: Partial<Decoy> = {}): Decoy => ({
  ...fact({ id: 'd', value: '0x1F3B' }),
  ...overrides,
});

test('recovered when the value is in the anchored scope', () => {
  expect(evaluateFact(fact(), [], corpus({ A: 'key == 0x1F3A' })).status).toBe('recovered');
});

test('contradicted when a decoy is in the anchored scope', () => {
  expect(evaluateFact(fact(), [decoy()], corpus({ A: 'key == 0x1F3B' })).status).toBe(
    'contradicted',
  );
});

test('missing when neither appears in the anchored scope', () => {
  expect(evaluateFact(fact(), [decoy()], corpus({ A: 'return 0;' })).status).toBe('missing');
});

test('unanchored when the anchor is absent', () => {
  expect(evaluateFact(fact(), [], corpus({ B: 'key == 0x1F3A' })).status).toBe('unanchored');
});

test('decoy outside the anchored scope is not contradicted', () => {
  const result = evaluateFact(
    fact(),
    [decoy({ anchor: 'B' })],
    corpus({ A: 'key == 0x1F3A', B: 'key == 0x1F3B' }),
  );
  expect(result.status).toBe('recovered');
});

test('budget_exhausted beats missing', () => {
  expect(evaluateFact(fact(), [], corpus({}, true)).status).toBe('budget_exhausted');
});

test('structural fact is recovered from file text without an anchor', () => {
  const structural = fact({
    anchor: undefined,
    checker: { type: 'structural-fact' },
    value: 'PIE',
    lanes: ['L0a'],
  });
  const c: Corpus = {
    anchorScopes: new Map(),
    fileText: '{"hardening":"PIE"}',
    collectedBytes: 0,
    exhausted: false,
  };
  expect(evaluateFact(structural, [], c).status).toBe('recovered');
});
