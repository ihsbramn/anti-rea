import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { TECHNIQUE_IDS } from '../src/protections/registry.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file: string) => readFileSync(join(root, file), 'utf8');

test('the quickstart references real package scripts', () => {
  const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
  for (const script of ['test', 'verify', 'antirea']) {
    expect(pkg.scripts[script]).toBeTruthy();
  }
});

test('every technique id has a docs entry', () => {
  const docs = read('docs/techniques.md');
  for (const id of TECHNIQUE_IDS) {
    expect(docs, `missing docs for ${id}`).toContain(`## ${id}`);
  }
});

test('relative documentation links resolve', () => {
  for (const file of [
    'README.md',
    'docs/index.md',
    'docs/getting-started.md',
    'docs/architecture.md',
    'docs/scope.md',
    'docs/scorecard.md',
    'docs/techniques.md',
    'docs/design.md',
    'baseline/README.md',
  ]) {
    const text = read(file);
    for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
      const target = match[1];
      if (/^(https?:|#|mailto:)/.test(target)) continue;
      const path = resolve(dirname(join(root, file)), target.split('#')[0]);
      expect(existsSync(path), `${file} -> ${target}`).toBe(true);
    }
  }
});
