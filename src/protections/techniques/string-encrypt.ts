import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Protection } from '../registry.js';

const MACRO = /ANTIREA_STR\("((?:[^"\\]|\\.)*)"\)/g;

/** Decode the small subset of C escapes the samples use. */
function decodeCLiteral(literal: string): number[] {
  const escapes: Record<string, number> = {
    n: 10,
    t: 9,
    r: 13,
    '0': 0,
    '\\': 92,
    '"': 34,
  };
  const bytes: number[] = [];
  for (let i = 0; i < literal.length; i++) {
    const ch = literal[i];
    if (ch === '\\' && i + 1 < literal.length) {
      const next = literal[++i];
      bytes.push(escapes[next] ?? next.charCodeAt(0));
    } else {
      bytes.push(ch.charCodeAt(0));
    }
  }
  return bytes;
}

function decoderBlock(index: number, plaintext: number[], key: number): string {
  const encrypted = plaintext.map((byte) => `0x${(byte ^ key).toString(16).padStart(2, '0')}`);
  return [
    `static const char *antirea_dec_${index}(const unsigned char *b, unsigned long n, volatile unsigned char k, char *o) {`,
    `  for (unsigned long i = 0; i < n; i++) o[i] = (char)(b[i] ^ k);`,
    `  o[n] = 0;`,
    `  return o;`,
    `}`,
    `static volatile const unsigned char antirea_enc_${index}[] = { ${encrypted.join(', ')} };`,
    `static char antirea_buf_${index}[${plaintext.length + 1}];`,
    `static const char *antirea_str_${index}(void) {`,
    `  return antirea_dec_${index}(antirea_enc_${index}, ${plaintext.length}, (unsigned char)${key}, antirea_buf_${index});`,
    `}`,
  ].join('\n');
}

async function cFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await cFiles(path)));
    } else if (entry.isFile() && path.endsWith('.c')) {
      files.push(path);
    }
  }
  return files.sort();
}

/**
 * Rewrite ANTIREA_STR("...") invocations into encrypted arrays decoded at
 * runtime. Key derivation is seeded so output is reproducible.
 */
export const stringEncrypt: Protection = {
  id: 'string-encrypt',
  stage: 'source',
  async apply(ctx) {
    let counter = 0;
    for (const file of await cFiles(join(ctx.workDir, 'src'))) {
      const source = await readFile(file, 'utf8');
      const blocks: string[] = [];

      const rewritten = source.replace(MACRO, (match, literal: string) => {
        if (literal.startsWith('ANTIREA_ANCHOR_')) return match;
        const plaintext = decodeCLiteral(literal);
        const key = ((ctx.seed * 131 + counter * 17) % 255) + 1;
        blocks.push(decoderBlock(counter, plaintext, key));
        return `antirea_str_${counter++}()`;
      });

      if (blocks.length > 0) {
        await writeFile(file, `${blocks.join('\n')}\n${rewritten}`);
      }
    }
  },
};
