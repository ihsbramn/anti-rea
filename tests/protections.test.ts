import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
  applyBundle,
  applyProtections,
  OracleFailed,
  resolveBundle,
  type Protection,
} from '../src/protections/registry.js';

const sampleDir = fileURLToPath(new URL('../samples/license-check', import.meta.url));
const tmp = () => mkdtemp(join(tmpdir(), 'antirea-prot-'));
const input = async () => ({ sampleDir, outDir: await tmp(), optLevel: '-O2' as const });

test('bundle resolves source transforms before post-build', async () => {
  const protections = await resolveBundle('minimal-plus-strings');
  expect(protections.map((p) => p.id)).toEqual(['string-encrypt', 'strip']);
});

test('strip removes local symbols', async () => {
  const out = await applyBundle(await input(), 'minimal', 1);
  const nm = execFileSync('nm', [out.binary], { encoding: 'utf8' });
  expect(nm).not.toContain('verify_key');
});

test('string-encrypt removes plaintext but keeps anchors', async () => {
  const out = await applyBundle(await input(), 'strings', 1);
  const bytes = await readFile(out.binary);
  expect(bytes.includes(Buffer.from('license invalid'))).toBe(false);
  expect(bytes.includes(Buffer.from('ANTIREA_ANCHOR_license_check_key'))).toBe(true);
});

test('oracle failure rejects a transform', async () => {
  const broken: Protection = {
    id: 'broken',
    stage: 'post-build',
    async apply(ctx) {
      await writeFile(ctx.binary, Buffer.from('not an executable'));
    },
  };
  await expect(applyProtections(await input(), [broken], 1)).rejects.toBeInstanceOf(OracleFailed);
});

test('unknown bundle errors', async () => {
  await expect(resolveBundle('nope')).rejects.toThrow(/unknown bundle/);
});

test('unknown technique errors', async () => {
  await expect(resolveBundle('broken')).rejects.toThrow(/unknown technique/);
});
