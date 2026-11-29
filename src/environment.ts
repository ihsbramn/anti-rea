import { createHash } from 'node:crypto';
import type { Config } from './config.js';

/** JSON.stringify with recursively sorted object keys. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * The comparability unit for a scorecard: the engines, the pinned REA build,
 * and the container image. Two scorecards are comparable only at the same digest.
 */
export function environmentDigest(config: Config): string {
  const payload = {
    engines: config.engines,
    rea: config.rea,
    container: config.container,
  };
  return `sha256:${createHash('sha256').update(canonical(payload)).digest('hex')}`;
}
