import { cp, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { buildSample, verifyOracle } from '../build.js';
import { loadManifest } from '../manifest.js';
import type { OptLevel } from '../types.js';
import { antiDebug } from './techniques/anti-debug.js';
import { cff } from './techniques/cff.js';
import { integrity } from './techniques/integrity.js';
import { junkBytes } from './techniques/junk-bytes.js';
import { opaquePredicates } from './techniques/opaque-predicates.js';
import { stringEncrypt } from './techniques/string-encrypt.js';
import { strip } from './techniques/strip.js';

export interface ProtectionContext {
  sampleDir: string;
  workDir: string;
  /** Empty until the source stage has built the artifact. */
  binary: string;
  seed: number;
  /** Source-stage transforms may append compiler flags. */
  extraCFlags: string[];
}

export interface Protection {
  id: string;
  stage: 'source' | 'post-build';
  apply(ctx: ProtectionContext): Promise<void>;
}

export interface ApplyInput {
  sampleDir: string;
  outDir: string;
  optLevel: OptLevel;
}

export interface ApplyResult {
  binary: string;
  applied: string[];
  sourceSha256: string;
}

export const TECHNIQUE_IDS = [
  'strip',
  'string-encrypt',
  'opaque-predicates',
  'junk-bytes',
  'cff',
  'integrity',
  'anti-debug',
] as const;

export class UnknownBundleError extends Error {
  constructor(name: string) {
    super(`unknown bundle: ${name}`);
    this.name = 'UnknownBundleError';
  }
}

export class UnknownTechniqueError extends Error {
  constructor(id: string) {
    super(`unknown technique: ${id}`);
    this.name = 'UnknownTechniqueError';
  }
}

export class OracleFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OracleFailed';
  }
}

const TECHNIQUES: Record<string, Protection> = {
  strip,
  'string-encrypt': stringEncrypt,
  'opaque-predicates': opaquePredicates,
  'junk-bytes': junkBytes,
  cff,
  integrity,
  'anti-debug': antiDebug,
};

const PROTECTIONS_PATH = fileURLToPath(
  new URL('../../protections/protections.yaml', import.meta.url),
);

async function bundleIds(name: string): Promise<string[]> {
  const document = parseYaml(await readFile(PROTECTIONS_PATH, 'utf8')) as {
    bundles?: Record<string, string[]>;
  };
  const ids = document.bundles?.[name];
  if (!ids) throw new UnknownBundleError(name);
  return ids;
}

/** Resolve a bundle, ordering all source transforms before post-build ones. */
export async function resolveBundle(name: string): Promise<Protection[]> {
  const ids = await bundleIds(name);
  const resolved = ids.map((id) => {
    const protection = TECHNIQUES[id];
    if (!protection) throw new UnknownTechniqueError(id);
    return protection;
  });
  return [
    ...resolved.filter((p) => p.stage === 'source'),
    ...resolved.filter((p) => p.stage === 'post-build'),
  ];
}

export async function applyProtections(
  input: ApplyInput,
  protections: Protection[],
  seed: number,
): Promise<ApplyResult> {
  const manifest = await loadManifest(input.sampleDir);
  const workDir = await mkdtemp(join(tmpdir(), 'antirea-work-'));
  await cp(join(input.sampleDir, 'src'), join(workDir, 'src'), { recursive: true });
  await cp(join(input.sampleDir, 'Makefile'), join(workDir, 'Makefile'));

  const extraCFlags: string[] = [];
  const ctx: ProtectionContext = {
    sampleDir: input.sampleDir,
    workDir,
    binary: '',
    seed,
    extraCFlags,
  };

  for (const protection of protections) {
    if (protection.stage === 'source') await protection.apply(ctx);
  }

  const built = await buildSample(input.sampleDir, {
    optLevel: input.optLevel,
    outDir: input.outDir,
    sourceDir: workDir,
    extraCFlags,
  });
  ctx.binary = built.binary;

  for (const protection of protections) {
    if (protection.stage === 'post-build') await protection.apply(ctx);
  }

  const oracle = await verifyOracle(built.binary, manifest.oracle);
  if (!oracle.ok) {
    throw new OracleFailed(
      `oracle failed: expected ${JSON.stringify(manifest.oracle.expect)}, got ${JSON.stringify(
        oracle.stdout.trim(),
      )}`,
    );
  }

  return {
    binary: built.binary,
    applied: protections.map((p) => p.id),
    sourceSha256: built.sourceSha256,
  };
}

export async function applyBundle(
  input: ApplyInput,
  bundle: string,
  seed: number,
): Promise<ApplyResult> {
  return applyProtections(input, await resolveBundle(bundle), seed);
}
