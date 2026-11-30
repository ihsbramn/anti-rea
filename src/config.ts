import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import type { LaneId } from './types.js';

const laneSchema = z.object({
  tools: z.array(z.string()),
  required: z.boolean(),
});

const lanesSchema = z.object({
  L0a: laneSchema,
  L0b: laneSchema,
  L1: laneSchema,
  L2: laneSchema,
  L2b: laneSchema,
});

const enginesSchema = z.object({
  engines: z.record(z.string()),
  container: z.object({
    image: z.string().min(1),
    digest: z.string().min(1),
  }),
});

const reaSchema = z.object({
  version: z.string().min(1),
  digest: z.string().min(1),
  /** Executable for the REA-compatible MCP server. */
  command: z.string().min(1),
  /** Arguments passed to the command. */
  args: z.array(z.string()),
});

export interface LaneConfig {
  tools: string[];
  required: boolean;
}

export interface Config {
  lanes: Record<LaneId, LaneConfig>;
  engines: Record<string, string>;
  rea: {
    version: string;
    digest: string;
    command: string;
    args: string[];
  };
  container: { image: string; digest: string };
}

export class ConfigError extends Error {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(`${message} (${path})`);
    this.name = 'ConfigError';
  }
}

async function readText(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    throw new ConfigError(path, `cannot read config: ${(error as Error).message}`);
  }
}

async function readJson(path: string): Promise<unknown> {
  const text = await readText(path);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ConfigError(path, `invalid JSON: ${(error as Error).message}`);
  }
}

export async function loadConfig(root: string): Promise<Config> {
  const lanesPath = join(root, 'lanes.yaml');
  const enginesPath = join(root, 'engines.lock.json');
  const reaPath = join(root, 'rea.lock.json');

  let lanesYaml: unknown;
  try {
    lanesYaml = parseYaml(await readText(lanesPath));
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    throw new ConfigError(lanesPath, `invalid YAML: ${(error as Error).message}`);
  }

  const lanes = lanesSchema.safeParse(lanesYaml);
  if (!lanes.success) {
    throw new ConfigError(lanesPath, `invalid lanes: ${lanes.error.issues[0]?.message}`);
  }

  const engines = enginesSchema.safeParse(await readJson(enginesPath));
  if (!engines.success) {
    throw new ConfigError(enginesPath, `invalid engine lock: ${engines.error.issues[0]?.message}`);
  }

  const rea = reaSchema.safeParse(await readJson(reaPath));
  if (!rea.success) {
    throw new ConfigError(reaPath, `invalid REA lock: ${rea.error.issues[0]?.message}`);
  }

  return {
    lanes: lanes.data,
    engines: engines.data.engines,
    container: engines.data.container,
    rea: rea.data,
  };
}
