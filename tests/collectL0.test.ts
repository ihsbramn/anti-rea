import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { evaluateFact } from '../src/check/evaluate.js';
import { collectL0a } from '../src/rea/collectL0a.js';
import { collectL0b } from '../src/rea/collectL0b.js';
import {
  CapabilityUnavailableError,
  createReaClient,
  type ReaClient,
} from '../src/rea/client.js';
import type { Manifest } from '../src/types.js';
import { startFakeReaServer, type FakeReaConfig } from './support/fakeReaServer.js';

const clients: ReaClient[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
});

async function artifact(magic: number[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'antirea-artifact-'));
  const path = join(dir, 'sample');
  await writeFile(path, Buffer.from(magic));
  return path;
}

async function client(config: FakeReaConfig): Promise<ReaClient> {
  const fake = await startFakeReaServer(config);
  const created = await createReaClient({
    command: fake.command,
    args: fake.args,
    env: fake.env,
    defaultTimeoutMs: 2_000,
  });
  clients.push(created);
  return created;
}

function manifest(facts: Manifest['facts']): Manifest {
  return {
    sample: 's',
    source_sha256: 'x',
    build: { compiler: 'cc', flags: [], platform: 'native' },
    oracle: { cmd: ['{binary}'], expect: '' },
    facts,
    decoys: [],
  };
}

const structural = {
  id: 'pie',
  kind: 'hardening' as const,
  value: 'PIE',
  anchor_scope: 'file' as const,
  checker: { type: 'structural-fact' as const },
  lanes: ['L0a' as const],
};

const textual = {
  id: 'key',
  kind: 'constant' as const,
  value: '0x1F3A',
  anchor: 'A',
  anchor_scope: 'function' as const,
  checker: { type: 'constant-in-anchored-scope' as const },
};

test('L0a evaluates structural facts only', async () => {
  const path = await artifact([0x7f, 0x45, 0x4c, 0x46]);
  const c = await client({ responses: { inspect_binary_hardening: { hardening: 'PIE' } } });
  const corpus = await collectL0a(c, path, manifest([structural, textual]));
  expect(corpus.notApplicable?.has('key')).toBe(true);
  expect(corpus.notApplicable?.has('pie')).toBe(false);
  expect(evaluateFact(structural, [], corpus).status).toBe('recovered');
  expect(evaluateFact(textual, [], corpus).status).toBe('not_applicable');
});

test('L0a reports a capability error when a built-in tool is missing', async () => {
  const path = await artifact([0x7f, 0x45, 0x4c, 0x46]);
  const c = await client({ errors: { inspect_artifact: { code: 'capability_unavailable' } } });
  await expect(collectL0a(c, path, manifest([structural]))).rejects.toBeInstanceOf(
    CapabilityUnavailableError,
  );
});

test('L0a records a per-tool applicability error and keeps going', async () => {
  const path = await artifact([0x7f, 0x45, 0x4c, 0x46]);
  const c = await client({ errors: { inspect_elf_notes: { code: 'no_note_data' } } });
  const corpus = await collectL0a(c, path, manifest([structural]));
  expect(corpus.fileText).toContain('inspect_elf_notes');
  expect(corpus.fileText).toContain('no_note_data');
});

test('L0b builds anchor scopes from rizin/objdump output', async () => {
  const path = await artifact([0x7f, 0x45, 0x4c, 0x46]);
  const c = await client({
    errors: { inspect_binary_layout: { code: 'capability_unavailable' } },
    responses: {
      execute_rizin_command: { output: 'ANTIREA_ANCHOR_A: key == 0x1F3A' },
    },
  });
  const corpus = await collectL0b(c, path, manifest([textual]));
  expect(corpus.anchorScopes.get('A')).toContain('0x1F3A');
});

test('L0b skips with a reason when no static tool is available', async () => {
  const path = await artifact([0x7f, 0x45, 0x4c, 0x46]);
  const c = await client({
    errors: {
      inspect_binary_layout: { code: 'capability_unavailable' },
      execute_rizin_command: { code: 'capability_unavailable' },
      inspect_with_objdump: { code: 'capability_unavailable' },
    },
  });
  await expect(collectL0b(c, path, manifest([textual]))).rejects.toThrow(/L0b requires/);
});
