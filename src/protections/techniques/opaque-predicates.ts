import type { Protection } from '../registry.js';

/** Seeded opaque predicate: the branch constant depends on the run seed. */
export const opaquePredicates: Protection = {
  id: 'opaque-predicates',
  stage: 'source',
  async apply(ctx) {
    ctx.extraCFlags.push('-DANTIREA_OPAQUE=1', `-DANTIREA_SEED=${ctx.seed}`);
  },
};
