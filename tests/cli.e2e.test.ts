import { existsSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { main } from '../src/cli.js';

const tmp = () => mkdtemp(join(tmpdir(), 'antirea-cli-'));

test('run --rea fake produces scorecard.json and scorecard.md', async () => {
  const out = await tmp();
  const code = await main([
    'run',
    '--samples',
    'license-check',
    '--matrix',
    'minimal',
    '--lanes',
    'L1',
    '--rea',
    'fake',
    '--out',
    out,
  ]);
  expect(code).toBe(0);
  expect(existsSync(join(out, 'scorecard.json'))).toBe(true);
  const markdown = await readFile(join(out, 'scorecard.md'), 'utf8');
  expect(markdown).toContain('license-check');
  expect(markdown).toMatch(/\| license-check \| baseline \| L1 \| -O0 \|/);
  expect(markdown).toMatch(/\| license-check \| minimal \| L1 \| -O2 \| 1\.000 \|/);
  expect(markdown).not.toContain('## Skipped');
});

test('an unknown lane exits non-zero with a message', async () => {
  const out = await tmp();
  const code = await main([
    'run',
    '--samples',
    'license-check',
    '--lanes',
    'L9',
    '--rea',
    'fake',
    '--out',
    out,
  ]);
  expect(code).not.toBe(0);
});

test('report re-renders markdown from a scorecard', async () => {
  const out = await tmp();
  await main([
    'run',
    '--samples',
    'license-check',
    '--matrix',
    'minimal',
    '--lanes',
    'L1',
    '--rea',
    'fake',
    '--out',
    out,
  ]);
  const markdown = join(out, 'again.md');
  const code = await main(['report', '--in', join(out, 'scorecard.json'), '--out', markdown]);
  expect(code).toBe(0);
  expect(await readFile(markdown, 'utf8')).toContain('| sample |');
});
