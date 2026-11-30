import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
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

test('string-encrypt leaves ANTIREA_ANCHOR_ literals untouched', async () => {
  const workDir = await mkdtemp(join(tmpdir(), 'antirea-anchor-'));
  await mkdir(join(workDir, 'src'));
  const source = [
    'const char *a = ANTIREA_STR("ANTIREA_ANCHOR_keep");',
    'const char *b = ANTIREA_STR("secret-value");',
  ].join('\n');
  await writeFile(join(workDir, 'src', 'main.c'), source);

  const { stringEncrypt } = await import('../src/protections/techniques/string-encrypt.js');
  await stringEncrypt.apply({
    sampleDir: workDir,
    workDir,
    binary: '',
    seed: 1,
    extraCFlags: [],
  });

  const rewritten = await readFile(join(workDir, 'src', 'main.c'), 'utf8');
  expect(rewritten).toContain('ANTIREA_STR("ANTIREA_ANCHOR_keep")');
  expect(rewritten).not.toContain('"secret-value"');
});

test('unknown bundle errors', async () => {
  await expect(resolveBundle('nope')).rejects.toThrow(/unknown bundle/);
});

test('unknown technique errors', async () => {
  await expect(resolveBundle('broken')).rejects.toThrow(/unknown technique/);
});
