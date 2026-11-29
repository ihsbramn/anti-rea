import { fileURLToPath } from 'node:url';

export interface FakeReaConfig {
  /** Structured content returned by a tool, keyed by tool name. */
  responses?: Record<string, unknown>;
  /** Tool calls that return an error code instead of a result. */
  errors?: Record<string, { code: string }>;
  /** Artificial delay before a tool responds, keyed by tool name. */
  delaysMs?: Record<string, number>;
  /** Per-tool response sequence, consumed in call order (last entry repeats). */
  sequences?: Record<string, unknown[]>;
}

export interface FakeReaServer {
  command: string;
  args: string[];
  env: Record<string, string>;
  stop(): Promise<void>;
}

/**
 * The fake server is a plain `.mjs` child process (the MCP stdio transport
 * requires a separate process), so behaviour is configured declaratively
 * through FAKE_REA_CONFIG rather than function references.
 */
export async function startFakeReaServer(config: FakeReaConfig = {}): Promise<FakeReaServer> {
  const entry = fileURLToPath(new URL('./fakeReaServerEntry.mjs', import.meta.url));
  const env: Record<string, string> = {
    FAKE_REA_CONFIG: JSON.stringify(config),
    PATH: process.env.PATH ?? '',
  };
  return {
    command: process.execPath,
    args: [entry],
    env,
    async stop() {
      // The client owns the child process; closing the client stops it.
    },
  };
}
