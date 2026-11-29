import { spawnSync } from 'node:child_process';
import type { Protection } from '../registry.js';

/** Remove local symbols. macOS keeps external symbols; Linux strips all. */
export const strip: Protection = {
  id: 'strip',
  stage: 'post-build',
  async apply(ctx) {
    const args =
      process.platform === 'darwin'
        ? ['-x', ctx.binary]
        : ['--strip-all', ctx.binary];
    const result = spawnSync('strip', args, { encoding: 'utf8' });
    if (result.error) {
      throw new Error(`strip failed: ${result.error.message}`);
    }
    if (result.status !== 0) {
      throw new Error(`strip failed (${result.status}): ${(result.stderr || '').trim()}`);
    }
  },
};
