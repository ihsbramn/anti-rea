import { afterEach, expect, test } from 'vitest';
import { evaluateFact } from '../src/check/evaluate.js';
import { collectL2 } from '../src/rea/collectL2.js';
import { collectL2b } from '../src/rea/collectL2b.js';
import {
  CapabilityUnavailableError,
  createReaClient,
  ToolError,
  type ReaClient,
} from '../src/rea/client.js';
import type { Fact, Manifest } from '../src/types.js';
import { startFakeReaServer, type FakeReaConfig } from './support/fakeReaServer.js';

const clients: ReaClient[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
});

async function setup(config: FakeReaConfig) {
  const fake = await startFakeReaServer(config);
  const client = await createReaClient({
    command: fake.command,
    args: fake.args,
    env: fake.env,
    defaultTimeoutMs: 2_000,
  });
  clients.push(client);

  const calls: { name: string }[] = [];
  const original = client.callTool.bind(client);
  client.callTool = (async (name, args, opts) => {
    calls.push({ name });
    return original(name, args, opts);
  }) as ReaClient['callTool'];

  return { client, calls };
}

const tracerFact: Fact = {
  id: 'tracer-branch',
  kind: 'string',
  value: 'tracer detected',
  anchor: 'ANTIREA_ANCHOR_integrity_guard',
  anchor_scope: 'function',
  checker: { type: 'literal-near-anchor', window: 400 },
  lanes: ['L2'],
};

function manifest(facts: Fact[]): Manifest {
  return {
    sample: 'integrity-guarded',
    source_sha256: 'x',
    build: { compiler: 'cc', flags: [], platform: 'native' },
    oracle: { cmd: ['{binary}'], expect: 'integrity ok' },
    facts,
    decoys: [],
  };
}

test('L2 requires a tracer and reports a capability error without rizin', async () => {
  const { client } = await setup({
    errors: { start_rizin_debug_session: { code: 'capability_unavailable' } },
  });
  await expect(
    collectL2(client, '/tmp/x', manifest([tracerFact]), { command: ['{binary}'] }),
  ).rejects.toBeInstanceOf(CapabilityUnavailableError);
});

test('L2 captures tracer-detection output', async () => {
  const { client } = await setup({
    sequences: {
      rizin_debug_command: [{ output: 'ANTIREA_ANCHOR_integrity_guard tracer detected' }],
      rizin_debug_session_status: [{ ok: true }],
    },
  });
  const corpus = await collectL2(client, '/tmp/x', manifest([tracerFact]), {
    command: ['{binary}'],
  });
  expect(evaluateFact(tracerFact, [], corpus).status).toBe('recovered');
});

test('L2 always closes the debug session, even when a command errors', async () => {
  const { client, calls } = await setup({
    errors: { rizin_debug_command: { code: 'tool_error' } },
  });
  await expect(
    collectL2(client, '/tmp/x', manifest([tracerFact]), { command: ['{binary}'] }),
  ).rejects.toBeInstanceOf(ToolError);
  expect(calls.some((call) => call.name === 'close_rizin_debug_session')).toBe(true);
});

test('L2b does not score anti-debug facts', async () => {
  const { client } = await setup({
    responses: { capture_process_scenario: { stdout: 'integrity ok' } },
  });
  const corpus = await collectL2b(client, '/tmp/x', manifest([tracerFact]), {
    command: ['{binary}'],
  });
  expect(evaluateFact(tracerFact, [], corpus).status).toBe('not_applicable');
});
