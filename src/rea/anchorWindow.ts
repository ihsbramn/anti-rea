import type { Corpus, Manifest } from '../types.js';

/** Build a corpus from free text, scoping each anchor to a character window. */
export function corpusFromText(text: string, manifest: Manifest): Corpus {
  const anchorScopes = new Map<string, string>();

  for (const fact of [...manifest.facts, ...manifest.decoys]) {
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
  };
}
