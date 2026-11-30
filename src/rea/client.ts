import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

export class ToolTimeoutError extends Error {
  constructor(tool: string, timeoutMs: number) {
    super(`tool ${tool} timed out after ${timeoutMs}ms`);
    this.name = 'ToolTimeoutError';
  }
}

export class ToolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ToolError';
  }
}

export class CapabilityUnavailableError extends ToolError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = 'CapabilityUnavailableError';
  }
}

export interface ReaClientOptions {
  command: string;
  args: string[];
  env?: Record<string, string>;
  defaultTimeoutMs?: number;
}

export interface CallOptions {
  timeoutMs?: number;
}

export type CapabilityState = 'available' | 'unavailable' | 'unknown';

export interface ReaClient {
  callTool<T = unknown>(
    name: string,
    args: Record<string, unknown>,
    opts?: CallOptions,
  ): Promise<T>;
  probeCapabilities(): Promise<Record<string, CapabilityState>>;
  close(): Promise<void>;
}

const CAPABILITY_TOOLS = [
  'open_binary',
  'inspect_binary_layout',
  'inspect_with_objdump',
  'execute_rizin_command',
  'start_rizin_debug_session',
  'capture_process_scenario',
] as const;

interface ToolResult {
  content?: { type: string; text?: string }[];
  structuredContent?: unknown;
  isError?: boolean;
}

function unwrap<T>(result: ToolResult): T {
  if (result.structuredContent !== undefined) return result.structuredContent as T;
  const first = result.content?.[0];
  if (first?.type === 'text' && typeof first.text === 'string') {
    try {
      return JSON.parse(first.text) as T;
    } catch {
      return first.text as T;
    }
  }
  return result as T;
}

/**
 * Codes that mean "this lane cannot run here", not "the call was wrong".
 * They map to a skipped lane, never an errored run.
 */
function isCapabilityCode(code: string): boolean {
  return (
    code === 'capability_unavailable' ||
    code === 'provider_unavailable' ||
    /unavailable|not_configured|_missing$|unsupported|no_provider/.test(code)
  );
}

function resultErrorCode(result: ToolResult): string | undefined {
  if (!result.isError) return undefined;
  const text = result.content?.[0]?.text;
  if (typeof text === 'string') {
    try {
      const parsed = JSON.parse(text) as { code?: unknown };
      if (typeof parsed.code === 'string') return parsed.code;
    } catch {
      const match = /"code"\s*:\s*"([^"]+)"/.exec(text);
      if (match) return match[1];
    }
  }
  return 'tool_error';
}

export async function createReaClient(opts: ReaClientOptions): Promise<ReaClient> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...process.env, ...opts.env })) {
    if (typeof value === 'string') env[key] = value;
  }

  const transport = new StdioClientTransport({
    command: opts.command,
    args: opts.args,
    env,
    stderr: 'pipe',
  });
  const client = new Client({ name: 'antirea', version: '0.1.0' }, { capabilities: {} });
  await client.connect(transport);

  const defaultTimeoutMs = opts.defaultTimeoutMs ?? 120_000;
  let closed = false;

  async function callTool<T = unknown>(
    name: string,
    args: Record<string, unknown>,
    callOpts?: CallOptions,
  ): Promise<T> {
    const timeoutMs = callOpts?.timeoutMs ?? defaultTimeoutMs;
    const call = client.callTool({ name, arguments: args });
    // A late rejection after a timeout must not surface as unhandled.
    call.catch(() => {});

    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ToolTimeoutError(name, timeoutMs)), timeoutMs);
      timer.unref?.();
    });

    let result: ToolResult;
    try {
      result = (await Promise.race([call, timeout])) as ToolResult;
    } finally {
      if (timer) clearTimeout(timer);
    }

    const code = resultErrorCode(result);
    if (code) {
      const message = result.content?.[0]?.text ?? `${name} failed`;
      if (isCapabilityCode(code)) {
        throw new CapabilityUnavailableError(code, message);
      }
      throw new ToolError(code, message);
    }

    return unwrap<T>(result);
  }

  return {
    callTool,
    async probeCapabilities() {
      try {
        const result = await callTool<{ capabilities?: Record<string, unknown> }>(
          'binary_session',
          {},
        );
        const capabilities = result?.capabilities ?? {};
        const out: Record<string, CapabilityState> = {};
        for (const tool of CAPABILITY_TOOLS) {
          out[tool] =
            capabilities[tool] === true
              ? 'available'
              : capabilities[tool] === false
                ? 'unavailable'
                : 'unknown';
        }
        return out;
      } catch (error) {
        if (error instanceof CapabilityUnavailableError) {
          return Object.fromEntries(CAPABILITY_TOOLS.map((tool) => [tool, 'unavailable']));
        }
        throw error;
      }
    },
    async close() {
      if (closed) return;
      closed = true;
      await client.close();
    },
  };
}
