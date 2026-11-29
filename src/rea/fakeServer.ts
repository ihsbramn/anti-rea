import { fileURLToPath } from 'node:url';

export interface FakeReaConfig {
  responses?: Record<string, unknown>;
  errors?: Record<string, { code: string }>;
  delaysMs?: Record<string, number>;
  sequences?: Record<string, unknown[]>;
}

export interface FakeReaServer {
  command: string;
  args: string[];
  env: Record<string, string>;
  stop(): Promise<void>;
}

/**
 * A fake REA MCP server for tests and `--rea fake` runs. It is a plain `.mjs`
 * child process because the MCP stdio transport needs a separate process, so
 * behaviour is declarative JSON rather than function references.
 */
export async function startFakeReaServer(config: FakeReaConfig = {}): Promise<FakeReaServer> {
  const entry = fileURLToPath(new URL('./fakeReaServerEntry.mjs', import.meta.url));
  return {
    command: process.execPath,
    args: [entry],
    env: {
      FAKE_REA_CONFIG: JSON.stringify(config),
      PATH: process.env.PATH ?? '',
    },
    async stop() {
      // The client owns the child process; closing the client stops it.
    },
  };
}
