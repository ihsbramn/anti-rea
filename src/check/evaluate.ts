import type { Corpus, Decoy, Fact, FactResult } from '../types.js';
import { runChecker } from './checkers.js';

/**
 * Resolve one fact against collected evidence.
 *
 * Status rules (spec §6):
 * - structural facts and anchor-less facts are judged against file text;
 * - an absent anchor is `budget_exhausted` when collection stopped early,
 *   otherwise `unanchored`;
 * - a decoy matching the fact's own anchor is `contradicted`;
 * - the fact matching its anchor is `recovered`, else `missing`.
 */
export function evaluateFact(fact: Fact, decoys: Decoy[], corpus: Corpus): FactResult {
  if (corpus.notApplicable?.has(fact.id)) {
    return { factId: fact.id, status: 'not_applicable' };
  }

  if (fact.checker.type === 'structural-fact' || !fact.anchor) {
    const recovered = runChecker(fact.checker, fact.value, fact.anchor ?? '', corpus);
    return { factId: fact.id, status: recovered ? 'recovered' : 'missing' };
  }

  const anchor = fact.anchor;
  if (!corpus.anchorScopes.has(anchor)) {
    return {
      factId: fact.id,
      status: corpus.exhausted ? 'budget_exhausted' : 'unanchored',
    };
  }

  const sameRole = decoys.filter(
    (decoy) => decoy.anchor === anchor && decoy.checker.type !== 'structural-fact',
  );
  if (sameRole.some((decoy) => runChecker(decoy.checker, decoy.value, anchor, corpus))) {
    return { factId: fact.id, status: 'contradicted' };
  }

  const recovered = runChecker(fact.checker, fact.value, anchor, corpus);
  return { factId: fact.id, status: recovered ? 'recovered' : 'missing' };
}
