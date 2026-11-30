import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { applyBundle, applyProtections } from '../src/protections/registry.js';
import { opaquePredicates } from '../src/protections/techniques/opaque-predicates.js';

const license = fileURLToPath(new URL('../samples/license-check', import.meta.url));
const integrity = fileURLToPath(new URL('../samples/integrity-guarded', import.meta.url));
const tmp = () => mkdtemp(join(tmpdir(), 'antirea-det-'));

const sha = async (path: string) =>
  createHash('sha256').update(await readFile(path)).digest('hex');

test('the same seed produces byte-identical binaries', async () => {
  const a = await applyBundle({ sampleDir: license, outDir: await tmp(), optLevel: '-O2' }, 'strings', 7);
  const b = await applyBundle({ sampleDir: license, outDir: await tmp(), optLevel: '-O2' }, 'strings', 7);
  expect(await sha(a.binary)).toBe(await sha(b.binary));
});

test('different seeds change the encrypted output', async () => {
  const a = await applyBundle({ sampleDir: license, outDir: await tmp(), optLevel: '-O2' }, 'strings', 7);
  const b = await applyBundle({ sampleDir: license, outDir: await tmp(), optLevel: '-O2' }, 'strings', 8);
  expect(await sha(a.binary)).not.toBe(await sha(b.binary));
});

test('opaque predicate constants are seeded and reproducible', async () => {
  const first = await applyProtections(
    { sampleDir: license, outDir: await tmp(), optLevel: '-O2' },
    [opaquePredicates],
    1,
  );
  const same = await applyProtections(
    { sampleDir: license, outDir: await tmp(), optLevel: '-O2' },
    [opaquePredicates],
    1,
  );
  const other = await applyProtections(
    { sampleDir: license, outDir: await tmp(), optLevel: '-O2' },
    [opaquePredicates],
    2,
  );
  expect(await sha(first.binary)).toBe(await sha(same.binary));
  expect(await sha(first.binary)).not.toBe(await sha(other.binary));
});

test('anti-debug reports a tracer when one is simulated', async () => {
  const built = await applyBundle(
    { sampleDir: integrity, outDir: await tmp(), optLevel: '-O2' },
    'dynamic-aware',
    3,
  );

  const normal = spawnSync(built.binary, [], { encoding: 'utf8' });
  expect(normal.stdout.trim()).toBe('integrity ok');

  const traced = spawnSync(built.binary, [], {
    encoding: 'utf8',
    env: { ...process.env, ANTIREA_FAKE_TRACER: '1' },
  });
  expect(traced.stdout.trim()).toBe('tracer detected');
});
