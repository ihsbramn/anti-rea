import { spawnSync } from 'node:child_process';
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
import { CapabilityUnavailableError, createReaClient, type ReaClient } from './rea/client.js';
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

function samplesDir(values: Values): string {
  return values['samples-dir'] ?? 'samples';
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

function oracleCommand(manifest: Manifest, artifact: string): string[] {
  return manifest.oracle.cmd.map((token) => (token === '{binary}' ? artifact : token));
}

async function collectForLane(
  lane: LaneId,
  client: ReaClient,
  artifact: string,
  manifest: Manifest,
): Promise<Corpus> {
  switch (lane) {
    case 'L0a':
      return collectL0a(client, artifact, manifest);
    case 'L0b':
      return collectL0b(client, artifact, manifest);
    case 'L1':
      return collectL1(client, artifact, manifest, { maxProcedures: 25, maxBytes: 2_000_000 });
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
  const lanes = parseLanes(values.lanes);
  const repeats = Number(values.repeats ?? 1);
  const seed = Number(values.seed ?? 1);
  const outDir = values.out ?? 'results/run';

  const config = await loadConfig(values.config ?? 'config');
  const digest = environmentDigest(config);

  const specs = expandMatrix({ samples, bundles, lanes, repeats, optLevels: ['-O2'] });
  const runs: RunRecord[] = [];

  for (const spec of specs) {
    const sampleDir = join(samplesDir(values), spec.sample);
    const started = Date.now();
    let binary: string;

    try {
      const manifest = await loadManifest(sampleDir);
      const work = await mkdtemp(join(tmpdir(), 'antirea-run-'));
      const applied = await applyBundle(
        { sampleDir, outDir: join(work, 'protected'), optLevel: spec.optLevel },
        spec.bundle,
        seed,
      );
      binary = applied.binary;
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

    const manifest = await loadManifest(sampleDir);
    const fake =
      values.rea === 'fake'
        ? await startFakeReaServer(fakeConfigFor(manifest))
        : {
            command: 'npx',
            args: ['-y', `rea-agents@${config.rea.version}`, 'mcp'],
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

    try {
      const corpus = await collectForLane(spec.lane, client, binary, manifest);
      const facts = manifest.facts.map((fact) => evaluateFact(fact, manifest.decoys, corpus));
      runs.push(
        record(spec, 'ran', digest, config.rea, facts, {
          wallMs: Date.now() - started,
          toolCalls,
          resultBytes: corpus.collectedBytes,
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

  const card = scoreRuns(runs, { environmentDigest: digest, rea: config.rea });
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'scorecard.json'), renderJson(card));
  await writeFile(join(outDir, 'scorecard.md'), renderMarkdown(card));
  return 0;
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
if (entry && fileURLToPath(import.meta.url) === entry) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
