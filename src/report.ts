import type { Scorecard } from './types.js';

/** JSON with recursively sorted object keys, so output is byte-stable. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

export function renderJson(card: Scorecard): string {
  return `${canonical(card)}\n`;
}

const number = (value: number | null): string => (value === null ? 'n/a' : value.toFixed(3));

export function renderMarkdown(card: Scorecard): string {
  const lines: string[] = [
    '# AntiRea scorecard',
    '',
    `Environment: \`${card.environmentDigest}\``,
    `REA: ${card.rea.version} (\`${card.rea.digest}\`)`,
    '',
    '| sample | bundle | lane | coverage | resistance | risk | anchoring | unresolved | runs | flags |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const row of card.rows) {
    lines.push(
      `| ${row.sample} | ${row.bundle} | ${row.lane} | ${number(row.coverage)} | ${number(
        row.resistance,
      )} | ${number(row.risk)} | ${number(row.anchoringRate)} | ${row.unresolvedFacts} | ${
        row.runs
      } | ${row.flags.join(', ')} |`,
    );
  }

  if (card.skipped.length > 0) {
    lines.push('', '## Skipped', '', '| sample | bundle | lane | reason |', '| --- | --- | --- | --- |');
    for (const entry of card.skipped) {
      lines.push(
        `| ${entry.spec.sample} | ${entry.spec.bundle} | ${entry.spec.lane} | ${entry.reason} |`,
      );
    }
  }

  return `${lines.join('\n')}\n`;
}
