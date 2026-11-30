import { createHash } from 'node:crypto';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { anchorSurvival } from '../src/check/anchorSurvival.js';
import { buildSample, verifyOracle } from '../src/build.js';
import { loadManifest } from '../src/manifest.js';
import { applyBundle, applyProtections } from '../src/protections/registry.js';
import { integrity } from '../src/protections/techniques/integrity.js';

const samples = [
  'license-check',
  'hash-router',
  'state-machine',
  'string-table',
  'integrity-guarded',
  'plausible-decoy',
] as const;

const bundles = ['minimal', 'strings', 'static-hard', 'dynamic-aware'] as const;

const dirOf = (id: string) => fileURLToPath(new URL(`../samples/${id}`, import.meta.url));
const tmp = () => mkdtemp(join(tmpdir(), 'antirea-tech-'));

test('integrity changes the protected binary', async () => {
  const sampleDir = dirOf('integrity-guarded');
  const sha = async (path: string) =>
    createHash('sha256').update(await readFile(path)).digest('hex');

  const plain = await applyProtections(
    { sampleDir, outDir: await tmp(), optLevel: '-O2' },
    [],
    1,
  );
  const guarded = await applyProtections(
    { sampleDir, outDir: await tmp(), optLevel: '-O2' },
    [integrity],
    1,
  );
  expect(await sha(guarded.binary)).not.toBe(await sha(plain.binary));
});

const singleAndPairwise = [
  'opaque-only',
  'junk-only',
  'cff-only',
  'integrity-only',
  'anti-debug-only',
  'strip-cff',
  'strings-opaque',
  'junk-strip',
] as const;

test.each(singleAndPairwise)('%s preserves the license-check oracle and anchors', async (bundle) => {
  const sampleDir = dirOf('license-check');
  const manifest = await loadManifest(sampleDir);
  const out = await applyBundle({ sampleDir, outDir: await tmp(), optLevel: '-O2' }, bundle, 3);
  expect((await verifyOracle(out.binary, manifest.oracle)).ok).toBe(true);
  for (const entry of await anchorSurvival(out.binary, manifest)) {
    expect(entry.present, `${bundle} lost anchor ${entry.anchor}`).toBe(true);
  }
});

test.each(samples)('%s preserves its oracle and anchors under every bundle', async (id) => {
  const sampleDir = dirOf(id);
  const manifest = await loadManifest(sampleDir);
  const baseline = await buildSample(sampleDir, { optLevel: '-O2', outDir: await tmp() });
  expect((await verifyOracle(baseline.binary, manifest.oracle)).ok).toBe(true);

  for (const bundle of bundles) {
    const out = await applyBundle({ sampleDir, outDir: await tmp(), optLevel: '-O2' }, bundle, 3);
    const oracle = await verifyOracle(out.binary, manifest.oracle);
    expect(oracle.ok, `${id}/${bundle} oracle: ${oracle.stdout}`).toBe(true);

    for (const entry of await anchorSurvival(out.binary, manifest)) {
      expect(entry.present, `${id}/${bundle} lost anchor ${entry.anchor}`).toBe(true);
    }
  }
});
