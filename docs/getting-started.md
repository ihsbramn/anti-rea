# Getting started

## Prerequisites

- **Node.js ≥ 24.22.1** and npm (see `package.json#engines`).
- A C compiler and `make` (`cc`, `gcc`, or `clang`) for building samples.
- Optional, per lane:
  - **Ghidra** (plus a JDK) for `L1` deep static analysis.
  - **Rizin** for `L2` tracer runs and `L0b` text.
  - **GNU objdump** for `L0b` text.
  - **pwntools** (Python) for `inspect_binary_layout`.
  - Hopper, IDA, or Kuna can substitute for Ghidra as REA providers.

The default analyzer command lives in `config/rea.lock.json` (`npx -y
rea-agents@<pin> mcp`). With `--rea fake`, no analyzer is needed. For a real
run, AntiRea launches any **REA-compatible MCP server**: override the command
with `--rea-command "npx -y <your-rea> mcp"`, or edit the lock file's
`command`/`args`.

## Install

```bash
git clone https://github.com/ihsbramn/anti-rea.git
cd anti-rea
npm ci
npm run verify
```

`verify` runs the typecheck, the full test suite (real sample builds), and the
guard that rejects committed binaries.

### Installed package

```bash
npm install -g @ihsbramn/antirea
antirea run --samples license-check --matrix minimal --lanes L1 --rea fake --out results/demo
```

Or run it without installing: `npx @ihsbramn/antirea run ...`. The CLI resolves
bundled samples, protections, and config from its package root.

The release is also mirrored to GitHub Packages, which requires a GitHub
token to install:

```bash
npm install @ihsbramn/antirea --registry=https://npm.pkg.github.com
```

## First run (offline)

```bash
npm run antirea -- run \
  --samples license-check \
  --matrix minimal \
  --lanes L1 \
  --rea fake \
  --out results/demo
```

This builds the sample, applies the `minimal` bundle (strip) and the
`baseline` bundle, runs both optimization levels, and writes:

- `results/demo/scorecard.json`
- `results/demo/scorecard.md`
- `results/demo/evidence/*.json` — the corpus each run collected.

The fake REA server returns the manifest's expected values, so this demo
exercises the harness, not a real analyzer.

## A real run

```bash
# e.g. Ghidra configured for REA
npm run antirea -- run \
  --samples license-check,hash-router \
  --matrix static-hard,dynamic-aware \
  --lanes L1 \
  --out results/ghidra
```

Omit `--rea fake`. Lanes whose engines are missing are reported under
`## Skipped` with a reason and are excluded from scores — they are never
counted as resistance. Add `--allow-skipped` when a provider-less host should
treat an all-skipped run as success rather than failure.

## Reading the scorecard

- `coverage` — fraction of facts recovered.
- `resistance` — `1 − coverage` (higher is harder).
- `risk` — fraction of facts where a decoy was asserted (the analyzer was
  wrong).
- `Δcov` / `resistanceDelta` — change against the `baseline` bundle at the same
  optimization level.
- `examinedRate` — how much of the judgeable set collection actually reached;
  low values make a row `INCONCLUSIVE`.
- `MISLEADING` — `risk > 0`: the protection produced false conclusions.
- `INCONCLUSIVE` — anchoring or examination was too weak to trust the row.

Full definitions: [scorecard](scorecard.md).

## Tuning

| Flag | Default | Meaning |
| --- | --- | --- |
| `--samples` | `license-check` | Comma-separated sample ids. |
| `--matrix` | `minimal` | Comma-separated bundles; `baseline` is added automatically. |
| `--lanes` | `L0a` | Comma-separated lanes. |
| `--rea` | real | `fake` for offline runs. |
| `--repeats` | `3` | Repeats per combination; drives `stability`. |
| `--seed` | `1` | Seed for string-encrypt and opaque predicates. |
| `--opt=<level>` | both `-O0` and `-O2` | Restrict to one optimization level. Use `--opt=-O2`. |
| `--config` | `config` | Lane and engine pins. |
| `--out` | `results/run` | Output directory. |
| `--allow-skipped` | off | Exit 0 when every run was skipped for lack of an engine. Errored runs still exit 1. Used by CI on provider-less runners. |
| `--rea-command <cmd>` | from `config/rea.lock.json` | Executable + args of the REA-compatible MCP server to launch. Whitespace-split; no shell quoting. |

## Troubleshooting

- **`Option '--opt' argument is ambiguous`** — pass `--opt=-O2`.
- **Rows show `n/a` coverage and `INCONCLUSIVE`** — nothing was scorable: the
  lane could not judge these facts, collection was exhausted, or the lane was
  skipped. Check `## Skipped` and the evidence files.
- **Environment digest looks like `sha256:unpinned`** — the engine/container
  pins have not been filled. Scores are only comparable at the same digest;
  run in the pinned container before publishing numbers.
- **Sample build fails** — confirm `cc` and `make` work and that
  `protections/include/antirea.h` is reachable (the harness passes its path).
