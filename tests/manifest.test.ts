import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { loadManifest } from '../src/manifest.js';

const fixture = (name: string) =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

test('valid manifest parses with anchors', async () => {
  const m = await loadManifest(fixture('valid'));
  expect(m.sample).toBe('license-check');
  expect(m.facts[0].anchor).toBe('ANTIREA_ANCHOR_license_check_key');
});

test('fact without anchor is rejected', async () => {
  await expect(loadManifest(fixture('no-anchor'))).rejects.toThrow(/anchor/);
});

test('unknown checker type is rejected', async () => {
  await expect(loadManifest(fixture('bad-checker'))).rejects.toThrow(/checker/);
});
