import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { CheckerType, Fact, LaneId, Manifest } from './types.js';

export class ManifestError extends Error {
  constructor(
    readonly manifestPath: string,
    message: string,
  ) {
    super(`${message} (${manifestPath})`);
    this.name = 'ManifestError';
  }
}

const LANE_IDS = ['L0a', 'L0b', 'L1', 'L2', 'L2b'] as const satisfies readonly LaneId[];

const CHECKER_TYPES = [
  'constant-in-anchored-scope',
  'literal-near-anchor',
  'structural-fact',
] as const satisfies readonly CheckerType[];

const checkerSchema = z.object({
  type: z.enum(CHECKER_TYPES, {
    errorMap: () => ({ message: 'unknown checker type' }),
  }),
  window: z.number().int().positive().optional(),
});

const factSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['constant', 'string', 'export', 'note', 'hardening']),
  value: z.string().min(1),
  anchor: z.string().min(1).optional(),
  anchor_scope: z.enum(['function', 'window', 'file']),
  checker: checkerSchema,
  lanes: z.array(z.enum(LANE_IDS)).min(1).optional(),
});

const manifestSchema = z.object({
  sample: z.string().min(1),
  source_sha256: z.string().min(1),
  build: z.object({
    compiler: z.string().min(1),
    flags: z.array(z.string()),
    platform: z.string().min(1),
  }),
  oracle: z.object({
    cmd: z.array(z.string()).min(1),
    expect: z.string(),
  }),
  facts: z.array(factSchema).min(1),
  decoys: z.array(factSchema),
});

/** Structural facts are the only facts allowed to omit an anchor. */
function anchorMayBeOmitted(fact: Fact): boolean {
  return fact.lanes?.length === 1 && fact.lanes[0] === 'L0a';
}

function validateAnchors(facts: Fact[], decoys: Fact[]): void {
  for (const fact of [...facts, ...decoys]) {
    if (!fact.anchor && !anchorMayBeOmitted(fact)) {
      throw new ManifestError('', `fact "${fact.id}" is missing an anchor`);
    }
  }
}

export async function loadManifest(sampleDir: string): Promise<Manifest> {
  const manifestPath = join(sampleDir, 'manifest.json');

  let raw: string;
  try {
    raw = await readFile(manifestPath, 'utf8');
  } catch (error) {
    throw new ManifestError(manifestPath, `cannot read manifest: ${(error as Error).message}`);
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    throw new ManifestError(manifestPath, `invalid JSON: ${(error as Error).message}`);
  }

  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    throw new ManifestError(manifestPath, `invalid manifest: ${issues}`);
  }

  const manifest = parsed.data as Manifest;
  try {
    validateAnchors(manifest.facts, manifest.decoys);
  } catch (error) {
    throw new ManifestError(manifestPath, (error as Error).message);
  }

  return manifest;
}
