import { open } from 'node:fs/promises';
import type { Corpus, Manifest } from '../types.js';
import { CapabilityUnavailableError, type ReaClient } from './client.js';
import { limitationsOf } from './limitations.js';

const COMMON = [
  'inspect_artifact',
  'inspect_binary_hardening',
  'inspect_native_exports',
  'inspect_native_initializers',
  'inspect_byte_entropy',
];

const ELF = [
  'inspect_elf_notes',
  'inspect_elf_dependencies',
  'inspect_elf_unwind_ranges',
  'inspect_dwarf_units',
];

const MACHO = ['inspect_macho', 'inspect_macho_function_starts', 'inspect_signature'];

async function magic(path: string): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(4);
    await handle.read(buffer, 0, 4, 0);
    return buffer;
  } finally {
    await handle.close();
  }
}

function toolsFor(m: Buffer): string[] {
  if (m.length < 4) return COMMON;
  if (m[0] === 0x7f && m[1] === 0x45 && m[2] === 0x4c && m[3] === 0x46) {
    return [...COMMON, ...ELF];
  }
  const magic32 = m.readUInt32BE(0);
  if (magic32 === 0xfeedfacf || m.readUInt32LE(0) === 0xfeedfacf || magic32 === 0xcafebabe) {
    return [...COMMON, ...MACHO];
  }
  return COMMON;
}

/**
 * L0a uses only REA's built-in inspectors, so it is the CI floor. Only
 * structural facts (declared `lanes: ['L0a']`) are judgeable here; every text
 * fact is marked `not_applicable` rather than scored as a miss.
 */
export async function collectL0a(
  client: ReaClient,
  artifact: string,
  manifest: Manifest,
): Promise<Corpus> {
  const tools = toolsFor(await magic(artifact));
  const parts: string[] = [];
  let limitations = 0;

  for (const tool of tools) {
    try {
      const result = await client.callTool(tool, { path: artifact }, { timeoutMs: 60_000 });
      limitations += limitationsOf(result);
      const record = result as { normalized_result?: unknown } | null;
      parts.push(JSON.stringify(record?.normalized_result ?? result));
    } catch (error) {
      // An engine that is absent skips the lane. An inspector that cannot read
      // this particular artifact (e.g. no DWARF) is a target-applicability
      // result, not a harness failure: record it and keep the other tools.
      if (error instanceof CapabilityUnavailableError) throw error;
      parts.push(JSON.stringify({ tool, error: (error as Error).message }));
    }
  }

  const notApplicable = new Set<string>();
  for (const fact of [...manifest.facts, ...manifest.decoys]) {
    const evaluable =
      fact.checker.type === 'structural-fact' &&
      (!fact.lanes || fact.lanes.includes('L0a'));
    if (!evaluable) notApplicable.add(fact.id);
  }

  const fileText = parts.join('\n');
  return {
    anchorScopes: new Map(),
    fileText,
    collectedBytes: fileText.length,
    exhausted: false,
    notApplicable,
    limitationsCount: limitations,
  };
}
