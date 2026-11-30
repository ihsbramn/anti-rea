import { expect, test } from 'vitest';
import { runChecker } from '../src/check/checkers.js';
import type { Corpus } from '../src/types.js';

const corpus = (scopes: Record<string, string>, fileText = ''): Corpus => ({
  anchorScopes: new Map(Object.entries(scopes)),
  fileText,
  collectedBytes: 0,
  exhausted: false,
});

test('constant matches hex spelling', () => {
  expect(
    runChecker(
      { type: 'constant-in-anchored-scope' },
      '0x1F3A',
      'A',
      corpus({ A: 'if (key == 0x1F3A) return 0;' }),
    ),
  ).toBe(true);
});

test('constant matches decimal spelling', () => {
  expect(
    runChecker({ type: 'constant-in-anchored-scope' }, '0x1F3A', 'A', corpus({ A: 'key == 7994' })),
  ).toBe(true);
});

test('small constants do not match bare decimal immediates', () => {
  expect(
    runChecker(
      { type: 'constant-in-anchored-scope' },
      '0x3',
      'A',
      corpus({ A: 'mov w0, #3' }),
    ),
  ).toBe(false);
});

test('constant does not match a larger constant', () => {
  expect(
    runChecker(
      { type: 'constant-in-anchored-scope' },
      '0x1F3A',
      'A',
      corpus({ A: 'key == 0x1F3AB' }),
    ),
  ).toBe(false);
});

test('literal matches inside the anchored scope', () => {
  expect(
    runChecker({ type: 'literal-near-anchor' }, 'license invalid', 'A', corpus({ A: '"license invalid"' })),
  ).toBe(true);
});

test('structural fact matches in file text without an anchor', () => {
  expect(
    runChecker(
      { type: 'structural-fact' },
      'PIE',
      '',
      corpus({}, '{"hardening":{"pie":true,"label":"PIE"}}'),
    ),
  ).toBe(true);
});
