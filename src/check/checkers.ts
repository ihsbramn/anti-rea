import type { Checker, Corpus } from '../types.js';

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Spellings a constant may legitimately take in analyzer output. */
export function constantForms(value: string): string[] {
  const trimmed = value.trim();
  const forms = new Set<string>([trimmed]);

  const hex = /^0x([0-9a-f]+)$/i.exec(trimmed);
  if (hex) {
    const parsed = Number.parseInt(hex[1], 16);
    forms.add(`0x${parsed.toString(16)}`);
    forms.add(`0x${parsed.toString(16).toUpperCase()}`);
    // Small decimal values collide with immediates and stack offsets, so only
    // multi-digit constants get a decimal spelling.
    if (parsed >= 0x1000) forms.add(String(parsed));
  } else if (/^\d+$/.test(trimmed)) {
    forms.add(`0x${Number.parseInt(trimmed, 10).toString(16)}`);
  }

  return [...forms];
}

/** Match a token without matching it as a prefix of a larger identifier/number. */
function containsToken(text: string, token: string): boolean {
  if (token === '') return false;
  const pattern = new RegExp(`(^|[^0-9a-zA-Z_])${escapeRegExp(token)}(?![0-9a-zA-Z_])`, 'i');
  return pattern.test(text);
}

export function runChecker(
  checker: Checker,
  value: string,
  anchor: string,
  corpus: Corpus,
): boolean {
  if (checker.type === 'structural-fact') {
    return corpus.fileText.includes(value);
  }

  const scope = anchor === '' ? undefined : corpus.anchorScopes.get(anchor);
  if (scope === undefined) return false;

  if (checker.type === 'literal-near-anchor') {
    return scope.includes(value);
  }

  return constantForms(value).some((form) => containsToken(scope, form));
}
