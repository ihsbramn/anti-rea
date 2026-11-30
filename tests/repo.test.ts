import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { parse } from 'yaml';

const script = fileURLToPath(new URL('../scripts/check-no-binaries.mjs', import.meta.url));
const workflow = fileURLToPath(new URL('../.github/workflows/ci.yml', import.meta.url));
const publishWorkflow = fileURLToPath(new URL('../.github/workflows/publish.yml', import.meta.url));
const packagesWorkflow = fileURLToPath(
  new URL('../.github/workflows/publish-github-packages.yml', import.meta.url),
);

function tempRepo(fileName: string, content: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), 'antirea-repo-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  writeFileSync(join(dir, fileName), content);
  execFileSync('git', ['add', fileName], { cwd: dir });
  return dir;
}

test('check-no-binaries rejects a tracked ELF', () => {
  const dir = tempRepo('sample.bin', Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 0, 0]));
  const result = spawnSync('node', [script, '--root', dir], { encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('sample.bin');
});

test('check-no-binaries accepts a source-only tree', () => {
  const dir = tempRepo('main.c', Buffer.from('int main(void) { return 0; }\n'));
  const result = spawnSync('node', [script, '--root', dir], { encoding: 'utf8' });
  expect(result.status).toBe(0);
});

test('the publish workflow uses OIDC and provenance', () => {
  const document = parse(readFileSync(publishWorkflow, 'utf8')) as {
    permissions?: Record<string, string>;
  };
  expect(document.permissions?.['id-token']).toBe('write');
  expect(readFileSync(publishWorkflow, 'utf8')).toContain('npm publish --provenance');
});

test('the GitHub Packages workflow publishes with package write permission', () => {
  const source = readFileSync(packagesWorkflow, 'utf8');
  const document = parse(source) as { permissions?: Record<string, string> };
  expect(document.permissions?.packages).toBe('write');
  expect(source).toContain('npm.pkg.github.com');
  expect(source).toContain('NODE_AUTH_TOKEN');
});

test('the CI workflow is valid YAML and declares verify, l0 and l1 jobs', () => {
  const yaml = readFileSync(workflow, 'utf8');
  const document = parse(yaml) as { jobs?: Record<string, unknown> };
  expect(Object.keys(document.jobs ?? {})).toEqual(
    expect.arrayContaining(['verify', 'l0', 'l1']),
  );
});
