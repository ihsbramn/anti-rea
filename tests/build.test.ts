import { mkdtemp, open, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { buildSample, verifyOracle } from '../src/build.js';

const sampleDir = fileURLToPath(new URL('../samples/license-check', import.meta.url));

const tmp = () => mkdtemp(join(tmpdir(), 'antirea-build-'));

async function magic(path: string): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(4);
    await handle.read(buffer, 0, 4, 0);
    return buffer;
  } finally {
    await handle.close();
  }
}

const isElfOrMachO = (m: Buffer) =>
  m.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46])) ||
  m.readUInt32BE(0) === 0xfeedfacf ||
  m.readUInt32LE(0) === 0xfeedfacf ||
  m.readUInt32BE(0) === 0xcafebabe;

test('builds a native executable at -O0 and -O2', async () => {
  for (const optLevel of ['-O0', '-O2'] as const) {
    const r = await buildSample(sampleDir, { optLevel, outDir: await tmp() });
    expect((await stat(r.binary)).size).toBeGreaterThan(0);
    expect(isElfOrMachO(await magic(r.binary))).toBe(true);
  }
});

test('oracle passes on the correct key', async () => {
  const r = await buildSample(sampleDir, { optLevel: '-O2', outDir: await tmp() });
  const o = await verifyOracle(r.binary, { cmd: ['{binary}', '--key', '1F3A'], expect: 'license ok' });
  expect(o.ok).toBe(true);
  expect(o.exitCode).toBe(0);
});

test('oracle fails when the expectation is wrong', async () => {
  const r = await buildSample(sampleDir, { optLevel: '-O2', outDir: await tmp() });
  const o = await verifyOracle(r.binary, { cmd: ['{binary}', '--key', '1F3A'], expect: 'license denied' });
  expect(o.ok).toBe(false);
});

test('source digest is stable across builds', async () => {
  const a = await buildSample(sampleDir, { optLevel: '-O0', outDir: await tmp() });
  const b = await buildSample(sampleDir, { optLevel: '-O2', outDir: await tmp() });
  expect(a.sourceSha256).toBe(b.sourceSha256);
});
