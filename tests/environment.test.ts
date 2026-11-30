import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { loadConfig, type Config } from '../src/config.js';
import { environmentDigest } from '../src/environment.js';

const configWith = (engines: Record<string, string>): Config => ({
  lanes: {
    L0a: { tools: [], required: false },
    L0b: { tools: ['objdump'], required: false },
    L1: { tools: ['ghidra'], required: false },
    L2: { tools: ['rizin'], required: false },
    L2b: { tools: [], required: false },
  },
  engines,
  rea: {
    version: '6.10.1',
    digest: 'sha256:rea',
    command: 'npx',
    args: ['rea-agents@6.10.1', 'mcp'],
  },
  container: { image: 'antirea/bench:0.1.0', digest: 'sha256:image' },
});

test('digest is stable across key order', () => {
  expect(environmentDigest(configWith({ ghidra: '11.x', jdk: '21' }))).toBe(
    environmentDigest(configWith({ jdk: '21', ghidra: '11.x' })),
  );
});

test('digest changes when an engine version changes', () => {
  expect(environmentDigest(configWith({ ghidra: '11.x' }))).not.toBe(
    environmentDigest(configWith({ ghidra: '12.x' })),
  );
});

test('loadConfig reads lanes, engine pins and the REA lock', async () => {
  const root = fileURLToPath(new URL('../config', import.meta.url));
  const config = await loadConfig(root);
  expect(config.lanes.L1.tools).toEqual(['ghidra']);
  expect(config.lanes.L0a.tools).toEqual([]);
  expect(config.engines.ghidra).toBe('unpinned');
  expect(config.rea.version).toBe('6.10.1');
  expect(config.rea.command).toBe('npx');
  expect(config.rea.args).toContain('rea-agents@6.10.1');
  expect(config.container.image).toBe('antirea/bench:unpinned');
});
