import type { LaneId, OptLevel, RunSpec } from './types.js';

export interface MatrixInput {
  samples: string[];
  bundles: string[];
  lanes: LaneId[];
  repeats: number;
  optLevels: OptLevel[];
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Expand every combination, in a deterministic order. */
export function expandMatrix(input: MatrixInput): RunSpec[] {
  const runs: RunSpec[] = [];
  for (const sample of input.samples) {
    for (const bundle of input.bundles) {
      for (const lane of input.lanes) {
        for (const optLevel of input.optLevels) {
          for (let repeat = 0; repeat < input.repeats; repeat++) {
            runs.push({ sample, bundle, lane, optLevel, repeat });
          }
        }
      }
    }
  }

  return runs.sort(
    (a, b) =>
      compareStrings(a.sample, b.sample) ||
      compareStrings(a.bundle, b.bundle) ||
      compareStrings(a.lane, b.lane) ||
      compareStrings(a.optLevel, b.optLevel) ||
      a.repeat - b.repeat,
  );
}
