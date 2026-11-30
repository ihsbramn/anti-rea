#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildSample, verifyOracle } from './build.js';
import { evaluateFact } from './check/evaluate.js';
import { loadConfig } from './config.js';
import { environmentDigest } from './environment.js';
import { loadManifest } from './manifest.js';
import { expandMatrix } from './matrix.js';
import { applyBundle } from './protections/registry.js';
import { collectL0a } from './rea/collectL0a.js';
import { collectL0b } from './rea/collectL0b.js';
import { collectL1 } from './rea/collectL1.js';
import { collectL2 } from './rea/collectL2.js';
import { collectL2b } from './rea/collectL2b.js';
import {
  CapabilityUnavailableError,
  createReaClient,
  type CapabilityState,
  type ReaClient,
} from './rea/client.js';
import { startFakeReaServer, type FakeReaConfig } from './rea/fakeServer.js';
import { renderJson, renderMarkdown } from './report.js';
import { scoreRuns } from './score.js';
import type { Corpus, LaneId, Manifest, OptLevel, RunRecord, RunSpec, Scorecard } from './types.js';

const LANES: LaneId[] = ['L0a', 'L0b', 'L1', 'L2', 'L2b'];

const OPTIONS = {
  sample: { type: 'string' },
  opt: { type: 'string' },
  out: { type: 'string' },
  samples: { type: 'string' },
  matrix: { type: 'string' },
  lanes: { type: 'string' },
  rea: { type: 'string' },
  in: { type: 'string' },
  config: { type: 'string' },
  seed: { type: 'string' },
  repeats: { type: 'string' },
  'samples-dir': { type: 'string' },
  'allow-skipped': { type: 'boolean' },
  'rea-command': { type: 'string' },
} as const;

type Values = {
  sample?: string;
  opt?: string;
  out?: string;
  samples?: string;
  matrix?: string;
  lanes?: string;
  rea?: string;
  in?: string;
  config?: string;
  seed?: string;
  repeats?: string;
  'samples-dir'?: string;
  'allow-skipped'?: boolean;
  'rea-command'?: string;
};

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`missing required ${name}`);
  return value;
}

function split(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function parseLanes(value: string | undefined): LaneId[] {
  const lanes = split(value) ?? ['L0a'];
  for (const lane of lanes) {
    if (!LANES.includes(lane as LaneId)) throw new Error(`unknown lane: ${lane}`);
  }
  return lanes as LaneId[];
}

/** Package root for installed CLI runs (`dist/cli.js` or `src/cli.ts`). */
function packageRoot(): string {
  return fileURLToPath(new URL('..', import.meta.url));
}

function defaultDir(configured: string | undefined, name: string): string {
  if (configured) return configured;
  if (existsSync(name)) return name;
  return join(packageRoot(), name);
}

function samplesDir(values: Values): string {
  return defaultDir(values['samples-dir'], 'samples');
}

function configDir(values: Values): string {
  return defaultDir(values.config, 'config');
}

async function cmdBuild(values: Values): Promise<number> {
  const sample = required(values.sample, '--sample');
  const sampleDir = join(samplesDir(values), sample);
  const manifest = await loadManifest(sampleDir);
  const result = await buildSample(sampleDir, {
    optLevel: (values.opt ?? '-O2') as OptLevel,
    outDir: values.out ?? join(sampleDir, 'out'),
  });
  const oracle = await verifyOracle(result.binary, manifest.oracle);
  process.stdout.write(`built ${result.binary} oracle=${oracle.ok ? 'ok' : 'FAILED'}\n`);
  return oracle.ok ? 0 : 1;
}

function fakeConfigFor(manifest: Manifest): FakeReaConfig {
  const anchors = [
    ...new Set(
      manifest.facts.map((fact) => fact.anchor).filter((anchor): anchor is string => !!anchor),
    ),
  ];
  const text = [...manifest.facts.map((fact) => fact.value), ...anchors].join('\n');
  return {
    responses: {
      binary_session: { capabilities: { open_binary: true } },
      open_binary: { ok: true },
      inspect_binary_layout: { output: text },
      execute_rizin_command: { output: text },
      inspect_with_objdump: { output: text },
    },
    sequences: {
      search_strings: [{ matches: [{ address: '0x1' }] }],
      xrefs: [{ references: [{ procedure: '0x2' }] }],
      analyze_function: [{ pseudocode: text }],
    },
  };
}

/**
 * Split a command line into argv without a shell. Whitespace only: values with
 * spaces are not supported (pass them through the config file instead).
 */
export function splitCommand(input: string): string[] {
  const parts = input.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) throw new Error('empty REA command');
  return parts;
}

/** The REA-compatible MCP server to launch for a real run. */
export function reaLaunch(
  override: string | undefined,
  configured: { command: string; args: string[] },
): { command: string; args: string[] } {
  if (override) {
    const [command, ...args] = splitCommand(override);
    return { command, args };
  }
  return { command: configured.command, args: configured.args };
}

function oracleCommand(manifest: Manifest, artifact: string): string[] {
  return manifest.oracle.cmd.map((token) => (token === '{binary}' ? artifact : token));
}

function laneRequiredTool(lane: LaneId): string | null {
  switch (lane) {
    case 'L1':
      return 'open_binary';
    case 'L2':
      return 'start_rizin_debug_session';
    case 'L2b':
      return 'capture_process_scenario';
    default:
      return null;
  }
}

async function collectForLane(
  lane: LaneId,
  client: ReaClient,
  artifact: string,
  manifest: Manifest,
  budget: { maxProcedures: number; maxBytes: number },
): Promise<Corpus> {
  switch (lane) {
    case 'L0a':
      return collectL0a(client, artifact, manifest);
    case 'L0b':
      return collectL0b(client, artifact, manifest);
    case 'L1':
      return collectL1(client, artifact, manifest, budget);
    case 'L2':
      return collectL2(client, artifact, manifest, {
        command: oracleCommand(manifest, artifact),
      });
    case 'L2b':
      return collectL2b(client, artifact, manifest, {
        command: oracleCommand(manifest, artifact),
      });
    default:
      throw new CapabilityUnavailableError(
        'capability_unavailable',
        `lane ${lane} is not implemented yet`,
      );
  }
}

function record(
  spec: RunSpec,
  status: RunRecord['status'],
  environment: string,
  rea: { version: string; digest: string },
  facts: RunRecord['facts'],
  metrics: RunRecord['metrics'],
  skipReason?: string,
): RunRecord {
  return { spec, status, facts, metrics, environmentDigest: environment, rea, skipReason };
}

async function cmdRun(values: Values): Promise<number> {
  const samples = split(values.samples) ?? ['license-check'];
  const bundles = split(values.matrix) ?? ['minimal'];
  if (!bundles.includes('baseline')) bundles.push('baseline');
  const lanes = parseLanes(values.lanes);
  const optLevels: OptLevel[] = values.opt ? [values.opt as OptLevel] : ['-O0', '-O2'];
  const repeats = Number(values.repeats ?? 3);
  if (!Number.isFinite(repeats) || repeats < 1) {
    throw new Error('--repeats must be a positive integer');
  }
  const seed = Number(values.seed ?? 1);
  if (!Number.isFinite(seed)) throw new Error('--seed must be a number');
  const outDir = values.out ?? 'results/run';
  const budget = { maxProcedures: 25, maxBytes: 2_000_000 };

  const config = await loadConfig(configDir(values));
  const digest = environmentDigest(config);

  const specs = expandMatrix({ samples, bundles, lanes, repeats, optLevels });
  const runs: RunRecord[] = [];
  let anyRan = false;

  await mkdir(join(outDir, 'evidence'), { recursive: true });

  for (const spec of specs) {
    const sampleDir = join(samplesDir(values), spec.sample);
    const started = Date.now();

    let manifest: Manifest;
    let applied: { binary: string; sourceSha256: string };
    try {
      manifest = await loadManifest(sampleDir);
      const work = await mkdtemp(join(tmpdir(), 'antirea-run-'));
      applied = await applyBundle(
        { sampleDir, outDir: join(work, 'protected'), optLevel: spec.optLevel },
        spec.bundle,
        seed,
      );
      if (
        manifest.source_sha256 !== 'computed-at-build' &&
        manifest.source_sha256 !== applied.sourceSha256
      ) {
        throw new Error(
          `source digest mismatch for ${spec.sample}: manifest ${manifest.source_sha256} != build ${applied.sourceSha256}`,
        );
      }
    } catch (error) {
      runs.push(
        record(
          spec,
          'errored',
          digest,
          config.rea,
          [],
          { wallMs: Date.now() - started, toolCalls: 0, resultBytes: 0 },
          (error as Error).message,
        ),
      );
      continue;
    }

    const launch = reaLaunch(values['rea-command'], config.rea);
    const fake =
      values.rea === 'fake'
        ? await startFakeReaServer(fakeConfigFor(manifest))
        : {
            command: launch.command,
            args: launch.args,
            env: {} as Record<string, string>,
            stop: async () => {},
          };

    const client = await createReaClient({
      command: fake.command,
      args: fake.args,
      env: fake.env,
    });

    let toolCalls = 0;
    const original = client.callTool.bind(client);
    client.callTool = (async (name, args, opts) => {
      toolCalls += 1;
      return original(name, args, opts);
    }) as ReaClient['callTool'];

    let probe: Record<string, CapabilityState> | null = null;
    try {
      probe = await client.probeCapabilities();
    } catch {
      probe = null;
    }

    const required = laneRequiredTool(spec.lane);
    if (probe !== null && required !== null && probe[required] === 'unavailable') {
      runs.push(
        record(
          spec,
          'skipped',
          digest,
          config.rea,
          [],
          { wallMs: Date.now() - started, toolCalls, resultBytes: 0 },
          `lane ${spec.lane} requires ${required}`,
        ),
      );
      await client.close();
      continue;
    }

    try {
      const corpus = await collectForLane(spec.lane, client, applied.binary, manifest, budget);
      const facts = manifest.facts.map((fact) => evaluateFact(fact, manifest.decoys, corpus));

      const evidenceName = `${spec.sample}_${spec.bundle}_${spec.lane}_${spec.optLevel}_${spec.repeat}.json`;
      await writeFile(
        join(outDir, 'evidence', evidenceName),
        JSON.stringify(
          {
            anchors: Object.fromEntries(corpus.anchorScopes),
            fileText: corpus.fileText,
            collectedBytes: corpus.collectedBytes,
            exhausted: corpus.exhausted,
            limitationsCount: corpus.limitationsCount ?? 0,
          },
          null,
          2,
        ),
      );

      anyRan = true;
      runs.push(
        record(spec, 'ran', digest, config.rea, facts, {
          wallMs: Date.now() - started,
          toolCalls,
          resultBytes: corpus.collectedBytes,
          limitationsCount: corpus.limitationsCount ?? 0,
        }),
      );
    } catch (error) {
      const capability = error instanceof CapabilityUnavailableError;
      runs.push(
        record(
          spec,
          capability ? 'skipped' : 'errored',
          digest,
          config.rea,
          [],
          { wallMs: Date.now() - started, toolCalls, resultBytes: 0 },
          (error as Error).message,
        ),
      );
    } finally {
      await client.close();
    }
  }

  const card = scoreRuns(runs, {
    environmentDigest: digest,
    rea: config.rea,
    seed,
    repeats,
    optLevels,
    budgets: budget,
  });
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'scorecard.json'), renderJson(card));
  await writeFile(join(outDir, 'scorecard.md'), renderMarkdown(card));

  const code = runExitCode(runs, values['allow-skipped'] === true);
  if (code !== 0) {
    for (const run of runs.filter((entry) => entry.status !== 'ran')) {
      process.stderr.write(
        `${run.spec.sample}/${run.spec.bundle}/${run.spec.lane}/${run.spec.optLevel}: ${run.status} — ${run.skipReason ?? ''}\n`,
      );
    }
  }
  return code;
}

/**
 * An errored run always fails. A run that produced scores succeeds. A host
 * with no provider may skip every run: that is honest, and `--allow-skipped`
 * lets CI accept it — but a skip is never silently a success otherwise.
 */
export function runExitCode(runs: RunRecord[], allowSkipped: boolean): number {
  if (runs.some((run) => run.status === 'errored')) return 1;
  if (runs.some((run) => run.status === 'ran')) return 0;
  return allowSkipped ? 0 : 1;
}

async function cmdReport(values: Values): Promise<number> {
  const input = required(values.in, '--in');
  const card = JSON.parse(await readFile(input, 'utf8')) as Scorecard;
  const output = values.out ?? input.replace(/\.json$/, '.md');
  await writeFile(output, renderMarkdown(card));
  return 0;
}

function cmdVerify(): number {
  for (const [command, args] of [
    ['npm', ['run', 'typecheck']],
    ['npm', ['test']],
    ['node', ['scripts/check-no-binaries.mjs']],
  ] as const) {
    const result = spawnSync(command, args, { stdio: 'inherit' });
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

export async function main(argv: string[]): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: OPTIONS,
    });
    const command = positionals[0];
    switch (command) {
      case 'build':
        return await cmdBuild(values as Values);
      case 'run':
        return await cmdRun(values as Values);
      case 'report':
        return await cmdReport(values as Values);
      case 'verify':
        return cmdVerify();
      default:
        throw new Error(`unknown command: ${command ?? '<none>'}`);
    }
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

const entry = process.argv[1];
try {
  // npm's bin symlink resolves to the real file; compare real paths so the
  // installed executable actually runs.
  if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
    main(process.argv.slice(2)).then((code) => {
      process.exitCode = code;
    });
  }
} catch {
  // Imported by a test or a non-file entrypoint: do not auto-run.
}
