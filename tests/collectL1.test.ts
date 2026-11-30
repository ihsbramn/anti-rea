import { afterEach, expect, test } from 'vitest';
import {
  CapabilityUnavailableError,
  createReaClient,
  ToolError,
  type ReaClient,
} from '../src/rea/client.js';
import { collectL1 } from '../src/rea/collectL1.js';
import type { Manifest } from '../src/types.js';
import { startFakeReaServer, type FakeReaConfig } from './support/fakeReaServer.js';

const clients: ReaClient[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
});

function manifest(...anchors: string[]): Manifest {
  return {
    sample: 's',
    source_sha256: 'x',
    build: { compiler: 'cc', flags: [], platform: 'native' },
    oracle: { cmd: ['{binary}'], expect: '' },
    facts: anchors.map((anchor, index) => ({
      id: `f${index}`,
      kind: 'constant',
      value: '0x1F3A',
      anchor,
      anchor_scope: 'function',
      checker: { type: 'constant-in-anchored-scope' },
    })),
    decoys: [],
  };
}

async function setup(config: FakeReaConfig) {
  const fake = await startFakeReaServer(config);
  const client = await createReaClient({
    command: fake.command,
    args: fake.args,
    env: fake.env,
    defaultTimeoutMs: 2_000,
  });
  clients.push(client);

  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const original = client.callTool.bind(client);
  client.callTool = (async (
    name: string,
    args: Record<string, unknown>,
    opts?: { timeoutMs?: number },
  ) => {
    calls.push({ name, args });
    return original(name, args, opts);
  }) as ReaClient['callTool'];

  return { client, calls };
}

const singleAnchor = {
  sequences: {
    search_strings: [{ matches: [{ address: '0x1000' }] }],
    xrefs: [{ references: [{ procedure: '0x2000' }] }],
    analyze_function: [{ pseudocode: 'unsigned long k = 0x1F3A;' }],
  },
} satisfies FakeReaConfig;

test('collects an anchor scope from search_strings + xrefs + analyze_function', async () => {
  const { client } = await setup(singleAnchor);
  const corpus = await collectL1(client, '/tmp/sample', manifest('A'), {
    maxProcedures: 25,
    maxBytes: 2_000_000,
  });
  expect(corpus.anchorScopes.get('A')).toContain('0x1F3A');
});

test('analyzes only anchor-bearing procedures', async () => {
  const { client, calls } = await setup(singleAnchor);
  await collectL1(client, '/tmp/sample', manifest('A'), {
    maxProcedures: 25,
    maxBytes: 2_000_000,
  });
  const analyses = calls.filter((call) => call.name === 'analyze_function');
  expect(analyses).toHaveLength(1);
  expect(analyses[0].args.procedure).toBe('0x2000');
});

test('respects maxProcedures and marks exhausted', async () => {
  const { client } = await setup({
    sequences: {
      search_strings: [{ matches: [{ address: '0x1000' }] }, { matches: [{ address: '0x3000' }] }],
      xrefs: [{ references: [{ procedure: '0x2000' }] }, { references: [{ procedure: '0x4000' }] }],
      analyze_function: [
        { pseudocode: 'a = 0x1F3A;' },
        { pseudocode: 'b = 0x1F3A;' },
      ],
    },
  });
  const corpus = await collectL1(client, '/tmp/sample', manifest('A', 'B'), {
    maxProcedures: 1,
    maxBytes: 2_000_000,
  });
  expect(corpus.exhausted).toBe(true);
  expect(corpus.anchorScopes.size).toBe(1);
});

test('a tiny byte budget marks exhausted without analyzing', async () => {
  const { client, calls } = await setup(singleAnchor);
  const corpus = await collectL1(client, '/tmp/sample', manifest('A'), {
    maxProcedures: 25,
    maxBytes: 5,
  });
  expect(corpus.exhausted).toBe(true);
  expect(calls.some((call) => call.name === 'analyze_function')).toBe(false);
});

test('provider unavailable maps to a capability error, not an empty corpus', async () => {
  const { client } = await setup({ errors: { open_binary: { code: 'capability_unavailable' } } });
  await expect(
    collectL1(client, '/tmp/sample', manifest('A'), { maxProcedures: 25, maxBytes: 1_000 }),
  ).rejects.toBeInstanceOf(CapabilityUnavailableError);
});

test('close_binary runs even when a tool errors', async () => {
  const { client, calls } = await setup({
    ...singleAnchor,
    errors: { analyze_function: { code: 'tool_error' } },
  });
  await expect(
    collectL1(client, '/tmp/sample', manifest('A'), { maxProcedures: 25, maxBytes: 1_000_000 }),
  ).rejects.toBeInstanceOf(ToolError);
  expect(calls.some((call) => call.name === 'close_binary')).toBe(true);
});
