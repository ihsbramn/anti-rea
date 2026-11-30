import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { buildSample, verifyOracle } from '../src/build.js';
import { loadManifest } from '../src/manifest.js';

const sampleIds = [
  'hash-router',
  'state-machine',
  'string-table',
  'integrity-guarded',
  'plausible-decoy',
] as const;

const dirOf = (id: string) => fileURLToPath(new URL(`../samples/${id}`, import.meta.url));
const tmp = () => mkdtemp(join(tmpdir(), 'antirea-sample-'));

test.each(sampleIds)('%s builds at -O0 and -O2 and passes its oracle', async (id) => {
  const sampleDir = dirOf(id);
  const manifest = await loadManifest(sampleDir);
  for (const optLevel of ['-O0', '-O2'] as const) {
    const built = await buildSample(sampleDir, { optLevel, outDir: await tmp() });
    const oracle = await verifyOracle(built.binary, manifest.oracle);
    expect(oracle.ok).toBe(true);
  }
});

test.each(sampleIds)('%s manifest is anchored and has at least one decoy', async (id) => {
  const manifest = await loadManifest(dirOf(id));
  expect(manifest.facts.length).toBeGreaterThan(0);
  expect(manifest.decoys.length).toBeGreaterThan(0);
  for (const fact of manifest.facts) expect(fact.anchor).toBeTruthy();
  for (const decoy of manifest.decoys) expect(decoy.anchor).toBeTruthy();
});

test('plausible-decoy keeps the decoy in the fact anchor scope', async () => {
  const manifest = await loadManifest(dirOf('plausible-decoy'));
  const fact = manifest.facts[0];
  const decoy = manifest.decoys[0];
  expect(decoy.anchor).toBe(fact.anchor);
  expect(decoy.anchor_scope).toBe(fact.anchor_scope);
});
