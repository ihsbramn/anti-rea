import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import type { OptLevel } from './types.js';

export interface BuildOptions {
  optLevel: OptLevel;
  outDir: string;
  /** Source directory to compile from; defaults to the sample itself. */
  sourceDir?: string;
  /** Extra compiler flags injected by source-stage protections. */
  extraCFlags?: string[];
}

export interface BuildResult {
  binary: string;
  sourceSha256: string;
}

export interface Oracle {
  cmd: string[];
  expect: string;
}

export interface OracleResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
}

async function collectFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(path)));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

/** Digest of the sample's `src/` tree: relative path + bytes, sorted. */
async function hashSources(sampleDir: string): Promise<string> {
  const files = (await collectFiles(join(sampleDir, 'src'))).sort();
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(relative(sampleDir, file));
    hash.update('\0');
    hash.update(await readFile(file));
    hash.update('\0');
  }
  return `sha256:${hash.digest('hex')}`;
}

export async function buildSample(
  sampleDir: string,
  opts: BuildOptions,
): Promise<BuildResult> {
  await mkdir(opts.outDir, { recursive: true });
  const binary = join(opts.outDir, 'sample');

  const absoluteSampleDir = resolve(sampleDir);
  const sourceDir = resolve(opts.sourceDir ?? sampleDir);
  const repoRoot = dirname(dirname(absoluteSampleDir));
  const includeDir = join(repoRoot, 'protections', 'include');

  const result = spawnSync(
    'make',
    [
      '-C',
      sourceDir,
      `OUT=${binary}`,
      `OPT=${opts.optLevel}`,
      `ANTIREA_INCLUDE=${includeDir}`,
      `EXTRA_CFLAGS=${(opts.extraCFlags ?? []).join(' ')}`,
    ],
    { encoding: 'utf8', timeout: 60_000 },
  );

  if (result.error) {
    throw new Error(`build failed: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `build failed (${result.status}): ${(result.stderr || result.stdout || '').trim()}`,
    );
  }

  return { binary, sourceSha256: await hashSources(absoluteSampleDir) };
}

export async function verifyOracle(binary: string, oracle: Oracle): Promise<OracleResult> {
  const [command, ...args] = oracle.cmd.map((token) => (token === '{binary}' ? binary : token));

  const result = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: 30_000,
    cwd: dirname(binary),
  });

  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  return {
    ok: stdout.trim() === oracle.expect.trim(),
    stdout,
    stderr,
    exitCode: result.status ?? -1,
  };
}
