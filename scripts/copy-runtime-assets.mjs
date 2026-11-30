#!/usr/bin/env node
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// tsc compiles TypeScript but does not copy the fake MCP server entry, which
// the built CLI needs for `--rea fake`.
const source = join(root, 'src', 'rea', 'fakeReaServerEntry.mjs');
const destination = join(root, 'dist', 'rea', 'fakeReaServerEntry.mjs');

await mkdir(dirname(destination), { recursive: true });
await copyFile(source, destination);
