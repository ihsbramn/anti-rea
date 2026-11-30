import type { Corpus, Manifest } from '../types.js';
import { corpusFromText } from './anchorWindow.js';
import type { ReaClient } from './client.js';
import { limitationsOf } from './limitations.js';

export interface L2Options {
  /** Oracle command; index 0 may be `{binary}`. */
  command: string[];
  timeoutMs?: number;
}

function textOf(result: unknown): string {
  const record = result as Record<string, unknown> | null;
  const nested = (record?.normalized_result as Record<string, unknown> | undefined)?.output;
  const value = record?.output ?? nested ?? record?.normalized_result ?? result;
  return typeof value === 'string' ? value : JSON.stringify(value ?? '');
}

/**
 * L2 runs the sample under Rizin's debugger — a real tracer — so tracer
 * detection is exercised. The session is always closed, including on error.
 */
export async function collectL2(
  client: ReaClient,
  artifact: string,
  manifest: Manifest,
  opts: L2Options,
): Promise<Corpus> {
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const outputs: string[] = [];
  let limitations = 0;

  await client.callTool('start_rizin_debug_session', { path: artifact }, { timeoutMs });

  try {
    const args = opts.command.slice(1).join(' ').trim();
    const run = await client.callTool(
      'rizin_debug_command',
      { command: args ? `doo ${args}` : 'doo' },
      { timeoutMs },
    );
    limitations += limitationsOf(run);
    outputs.push(textOf(run));

    const status = await client.callTool('rizin_debug_session_status', {}, { timeoutMs });
    limitations += limitationsOf(status);
    outputs.push(textOf(status));
  } finally {
    await client.callTool('close_rizin_debug_session', {}).catch(() => {});
  }

  const corpus = corpusFromText(outputs.join('\n'), manifest);
  corpus.limitationsCount = limitations;
  return corpus;
}
