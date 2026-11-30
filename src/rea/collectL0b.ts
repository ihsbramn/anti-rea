import type { Corpus, Manifest } from '../types.js';
import { CapabilityUnavailableError, type ReaClient } from './client.js';
import { limitationsOf } from './limitations.js';

function textOf(result: unknown): string {
  const record = result as Record<string, unknown> | null;
  const nested = (record?.normalized_result as Record<string, unknown> | undefined)?.output;
  const value = record?.output ?? nested ?? record?.normalized_result ?? result;
  return typeof value === 'string' ? value : JSON.stringify(value ?? '');
}

/**
 * L0b reads external static tools (pwntools layout, Rizin, GNU objdump). It is
 * skipped with a reason when none is available; a successful layout read is
 * enough to run even if the textual tools are missing (anchors then resolve as
 * `unanchored`, which is honest).
 */
export async function collectL0b(
  client: ReaClient,
  artifact: string,
  manifest: Manifest,
): Promise<Corpus> {
  const outputs: string[] = [];
  let available = 0;
  let limitations = 0;

  async function attempt(tool: string, args: Record<string, unknown>): Promise<void> {
    try {
      const result = await client.callTool(tool, { path: artifact, ...args }, { timeoutMs: 60_000 });
      available += 1;
      limitations += limitationsOf(result);
      outputs.push(textOf(result));
    } catch (error) {
      if (error instanceof CapabilityUnavailableError) return;
      throw error;
    }
  }

  await attempt('inspect_binary_layout', {});
  await attempt('execute_rizin_command', { command: 'aaa; izz; pdf @@f' });
  await attempt('inspect_with_objdump', { args: ['-d', '-t'] });

  if (available === 0) {
    throw new CapabilityUnavailableError(
      'capability_unavailable',
      'L0b requires inspect_binary_layout, rizin, or objdump',
    );
  }

  const text = outputs.join('\n');
  const anchorScopes = new Map<string, string>();

  for (const fact of manifest.facts) {
    if (!fact.anchor || anchorScopes.has(fact.anchor)) continue;
    const index = text.indexOf(fact.anchor);
    if (index < 0) continue;
    const window = fact.checker.window ?? 400;
    const start = Math.max(0, index - window);
    const end = Math.min(text.length, index + fact.anchor.length + window);
    anchorScopes.set(fact.anchor, text.slice(start, end));
  }

  return {
    anchorScopes,
    fileText: text,
    collectedBytes: text.length,
    exhausted: false,
    limitationsCount: limitations,
  };
}
