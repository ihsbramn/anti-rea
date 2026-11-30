import type { Corpus, Manifest } from '../types.js';
import { corpusFromText } from './anchorWindow.js';
import type { ReaClient } from './client.js';
import { limitationsOf } from './limitations.js';

export interface L2bOptions {
  command: string[];
  timeoutMs?: number;
}

/**
 * L2b is the behavior control: a PTY run with no tracer. It observes output
 * but can never exercise tracer detection, so facts scoped to another lane
 * (for example `lanes: ['L2']`) are marked `not_applicable` rather than missed.
 */
export async function collectL2b(
  client: ReaClient,
  artifact: string,
  manifest: Manifest,
  opts: L2bOptions,
): Promise<Corpus> {
  const result = await client.callTool(
    'capture_process_scenario',
    { path: artifact, command: opts.command },
    { timeoutMs: opts.timeoutMs ?? 120_000 },
  );

  const record = result as Record<string, unknown> | null;
  const stdout = typeof record?.stdout === 'string' ? record.stdout : '';
  const text = `${stdout}\n${JSON.stringify(result ?? '')}`;

  const corpus = corpusFromText(text, manifest);
  corpus.limitationsCount = limitationsOf(result);
  corpus.notApplicable = new Set(
    manifest.facts
      .filter((fact) => fact.lanes !== undefined && !fact.lanes.includes('L2b'))
      .map((fact) => fact.id),
  );
  return corpus;
}
