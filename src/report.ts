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
    `Seed: ${card.meta.seed} · repeats: ${card.meta.repeats} · opt levels: ${card.meta.optLevels.join(
      ', ',
    )} · budget: ${card.meta.budgets.maxProcedures} procedures / ${card.meta.budgets.maxBytes} bytes`,
    '',
    '| sample | bundle | lane | opt | coverage | Δcov | resistance | risk | anchoring | examined | stability | unresolved | runs | flags |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const row of card.rows) {
    lines.push(
      `| ${row.sample} | ${row.bundle} | ${row.lane} | ${row.optLevel} | ${number(
        row.coverage,
      )} | ${number(row.coverageDelta)} | ${number(row.resistance)} | ${number(
        row.risk,
      )} | ${number(row.anchoringRate)} | ${number(row.examinedRate)} | ${number(
        row.stability,
      )} | ${row.unresolvedFacts} | ${row.runs} | ${row.flags.join(', ')} |`,
    );
  }

  if (card.skipped.length > 0) {
    lines.push('', '## Skipped', '', '| sample | bundle | lane | opt | reason |', '| --- | --- | --- | --- | --- |');
    for (const entry of card.skipped) {
      lines.push(
        `| ${entry.spec.sample} | ${entry.spec.bundle} | ${entry.spec.lane} | ${entry.spec.optLevel} | ${entry.reason} |`,
      );
    }
  }

  return `${lines.join('\n')}\n`;
}
