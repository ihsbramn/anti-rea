import type { Protection } from '../registry.js';

/** A source-stage technique that enables a compile-time define in the sample. */
export function flagTechnique(id: string, define: string): Protection {
  const flag = `-D${define}=1`;
  return {
    id,
    stage: 'source',
    async apply(ctx) {
      if (!ctx.extraCFlags.includes(flag)) ctx.extraCFlags.push(flag);
    },
  };
}
