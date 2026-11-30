import { readFile } from 'node:fs/promises';
import type { Manifest } from '../types.js';

/** Whether each role anchor is still present in the protected binary. */
export async function anchorSurvival(
  binary: string,
  manifest: Manifest,
): Promise<{ anchor: string; present: boolean }[]> {
  const bytes = await readFile(binary);
  const anchors = [
    ...new Set(
      [...manifest.facts, ...manifest.decoys]
        .map((fact) => fact.anchor)
        .filter((anchor): anchor is string => !!anchor),
    ),
  ];
  return anchors.map((anchor) => ({ anchor, present: bytes.includes(Buffer.from(anchor)) }));
}
