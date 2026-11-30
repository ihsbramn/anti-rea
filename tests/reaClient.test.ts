import { afterEach, expect, test } from 'vitest';
import {
  CapabilityUnavailableError,
  createReaClient,
  ToolTimeoutError,
  type ReaClient,
} from '../src/rea/client.js';
import { startFakeReaServer, type FakeReaConfig } from './support/fakeReaServer.js';

const open: ReaClient[] = [];

afterEach(async () => {
  for (const client of open.splice(0)) await client.close();
});

async function client(config: FakeReaConfig = {}): Promise<ReaClient> {
  const fake = await startFakeReaServer(config);
  const created = await createReaClient({
    command: fake.command,
    args: fake.args,
    env: fake.env,
    defaultTimeoutMs: 5_000,
  });
  open.push(created);
  return created;
}

test('initializes and calls a tool', async () => {
  const c = await client({ responses: { binary_session: { ok: true } } });
  const result = await c.callTool<{ ok: boolean }>('binary_session', {});
  expect(result.ok).toBe(true);
});

test('timeout rejects with ToolTimeoutError', async () => {
  const c = await client({ delaysMs: { binary_session: 500 } });
  await expect(c.callTool('binary_session', {}, { timeoutMs: 50 })).rejects.toBeInstanceOf(
    ToolTimeoutError,
  );
});

test('capability_unavailable maps to CapabilityUnavailableError', async () => {
  const c = await client({ errors: { open_binary: { code: 'capability_unavailable' } } });
  await expect(c.callTool('open_binary', {})).rejects.toBeInstanceOf(CapabilityUnavailableError);
});

test('provider-not-configured maps to a capability error', async () => {
  const c = await client({ errors: { open_binary: { code: 'provider_not_configured' } } });
  await expect(c.callTool('open_binary', {})).rejects.toBeInstanceOf(CapabilityUnavailableError);
});

test('probe reports unavailable tools', async () => {
  const c = await client({
    responses: {
      binary_session: {
        capabilities: { open_binary: false, start_rizin_debug_session: true },
      },
    },
  });
  expect(await c.probeCapabilities()).toMatchObject({
    open_binary: 'unavailable',
    start_rizin_debug_session: 'available',
  });
});

test('close is idempotent', async () => {
  const c = await client();
  await c.close();
  await c.close();
});
