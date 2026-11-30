#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const rootIndex = args.indexOf('--root');
const root = resolve(rootIndex >= 0 ? args[rootIndex + 1] : process.cwd());

function magic(path) {
  const fd = openSync(path, 'r');
  try {
    const buffer = Buffer.alloc(4);
    const read = readSync(fd, buffer, 0, 4, 0);
    return read === 4 ? buffer : Buffer.alloc(0);
  } finally {
    closeSync(fd);
  }
}

function binaryKind(bytes) {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return 'ELF';
  }
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return 'PE';
  const be = bytes.readUInt32BE(0);
  const le = bytes.readUInt32LE(0);
  if (
    be === 0xfeedfacf ||
    le === 0xfeedfacf ||
    be === 0xfeedface ||
    le === 0xfeedface ||
    be === 0xcefaedfe ||
    le === 0xcefaedfe ||
    be === 0xcafebabe ||
    le === 0xcafebabe
  ) {
    return 'Mach-O';
  }
  return null;
}

let files;
try {
  files = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'buffer' })
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
} catch (error) {
  console.error(`cannot list tracked files in ${root}: ${error.message}`);
  process.exit(2);
}

const offenders = [];
for (const file of files) {
  try {
    const kind = binaryKind(magic(join(root, file)));
    if (kind) offenders.push(`${file} (${kind})`);
  } catch {
    // Unreadable tracked entries are not binaries we can judge; ignore.
  }
}

if (offenders.length > 0) {
  console.error(`tracked binaries are not allowed:\n${offenders.map((o) => `  ${o}`).join('\n')}`);
  process.exit(1);
}
