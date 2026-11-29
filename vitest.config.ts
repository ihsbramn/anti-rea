import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * TypeScript's NodeNext resolution requires `.js` specifiers for relative
 * imports, but the sources on disk are `.ts`. Map `./x.js` to `./x.ts` when
 * the TypeScript file exists so Vitest can load the sources directly.
 */
const resolveTsFromJs = {
  name: 'resolve-ts-from-js',
  enforce: 'pre' as const,
  resolveId(source: string, importer?: string) {
    if (!importer || !source.startsWith('.') || !source.endsWith('.js')) return null;
    const importerPath = importer.startsWith('file:') ? fileURLToPath(importer) : importer;
    const candidate = resolve(dirname(importerPath), source.replace(/\.js$/, '.ts'));
    return existsSync(candidate) ? candidate : null;
  },
};

export default defineConfig({
  plugins: [resolveTsFromJs],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
