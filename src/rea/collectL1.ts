import type { Corpus, Manifest } from '../types.js';
import type { ReaClient } from './client.js';
import { limitationsOf } from './limitations.js';

export interface L1Budget {
  maxProcedures: number;
  maxBytes: number;
}

function bytes(value: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(value) ?? '');
  } catch {
    return 0;
  }
}

function arrayField(result: unknown, key: string): unknown[] {
  const record = result as Record<string, unknown> | null;
  const nested = (record?.normalized_result as Record<string, unknown> | undefined)?.[key];
  const value = nested ?? record?.[key];
  return Array.isArray(value) ? value : [];
}

function textOf(result: unknown): string {
  const record = result as Record<string, unknown> | null;
  const nested = record?.normalized_result as Record<string, unknown> | undefined;
  const parts = [
    nested?.pseudocode ?? record?.pseudocode,
    nested?.assembly ?? record?.assembly,
  ].filter((part): part is string => typeof part === 'string' && part.length > 0);
  return parts.length > 0 ? parts.join('\n') : JSON.stringify(result ?? '');
}

/**
 * Collect L1 (deep-static) evidence for every anchored fact: locate the anchor
 * string, find the procedures that reference it, and keep their summaries.
 * Stops at the budget and reports `exhausted` so exhaustion is never scored as
 * a miss.
 */
export async function collectL1(
  client: ReaClient,
  artifact: string,
  manifest: Manifest,
  budget: L1Budget,
): Promise<Corpus> {
  const anchorScopes = new Map<string, string>();
  let collectedBytes = 0;
  let procedures = 0;
  let exhausted = false;
  let limitations = 0;

  await client.callTool(
    'open_binary',
    { path: artifact, provider_id: 'auto' },
    { timeoutMs: 120_000 },
  );

  try {
    const anchors = [
      ...new Set(
        manifest.facts
          .filter((fact) => fact.anchor && (!fact.lanes || fact.lanes.includes('L1')))
          .map((fact) => fact.anchor as string),
      ),
    ];

    for (const anchor of anchors) {
      if (exhausted) break;

      const search = await client.callTool('search_strings', { pattern: anchor });
      collectedBytes += bytes(search);
      limitations += limitationsOf(search);
      if (collectedBytes >= budget.maxBytes) {
        exhausted = true;
        break;
      }

      const seen = new Set<string>();
      const parts: string[] = [];

      for (const match of arrayField(search, 'matches')) {
        const address = (match as { address?: unknown } | null)?.address;
        if (typeof address !== 'string') continue;

        const refs = await client.callTool('xrefs', { address });
        collectedBytes += bytes(refs);
        limitations += limitationsOf(refs);
        if (collectedBytes >= budget.maxBytes) {
          exhausted = true;
          break;
        }

        for (const ref of arrayField(refs, 'references')) {
          const record = ref as { procedure?: unknown; address?: unknown } | null;
          const procedure =
            typeof record?.procedure === 'string'
              ? record.procedure
              : typeof record?.address === 'string'
                ? record.address
                : undefined;
          if (!procedure || seen.has(procedure)) continue;

          if (procedures >= budget.maxProcedures || collectedBytes >= budget.maxBytes) {
            exhausted = true;
            break;
          }

          const analysis = await client.callTool('analyze_function', {
            procedure,
            detail: 'summary',
          });
          procedures += 1;
          collectedBytes += bytes(analysis);
          limitations += limitationsOf(analysis);
          seen.add(procedure);
          parts.push(textOf(analysis));
        }

        if (exhausted) break;
      }

      if (parts.length > 0) anchorScopes.set(anchor, parts.join('\n'));
    }
  } finally {
    await client.callTool('close_binary', {}).catch(() => {});
  }

  return { anchorScopes, fileText: '', collectedBytes, exhausted, limitationsCount: limitations };
}
