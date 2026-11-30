# AntiRea

**A benchmark-driven protection lab for reverse-engineering resistance.**

AntiRea builds small programs with known anti-reverse-engineering protections,
runs an **REA-compatible MCP analyzer** against them, and scores what the
analyzer **recovered, missed, or got wrong** — against ground truth.

The product is the measurement, not a protection kit. Protections exist as a
test corpus. Every result is anchored to a fact declared in a manifest, so a
scorecard can say "REA recovered this constant", "REA missed it", or the
failure that matters most: **"REA asserted a false value for this role."**

## Why

Most "anti-RE" collections are technique zoos with no evidence they work.
AntiRea makes each technique answerable:

- **resistance** — how much analysis it actually blocked (`1 − coverage`).
- **risk** — whether it made the analyzer confidently wrong
  (`misinference rate`). A bundle that raises resistance and risk at the same
  time is flagged **`MISLEADING`**: the analyzer is wrong, not blocked.

Scores are always compared to an **unprotected build at the same optimization
level**, so a result is the technique's delta, not the compiler's.

## Quickstart

Requires Node.js **≥ 24.22.1** and a C compiler with `make`.

```bash
git clone https://github.com/ihsbramn/anti-rea.git
cd anti-rea
npm ci
npm run verify                     # typecheck + 100+ tests + no-binaries guard

# Offline demo: no analyzer or provider needed
npm run antirea -- run \
  --samples license-check --matrix minimal --lanes L1 --rea fake \
  --out results/demo
```

Open `results/demo/scorecard.md`. For a real run, omit `--rea fake` and point
AntiRea at any REA-compatible MCP server with
`--rea-command "npx -y <your-rea> mcp"` (the default command is configured in
`config/rea.lock.json`). Configure an analysis provider (Ghidra, Hopper, IDA, or
Kuna) in that analyzer as it expects.

See [getting started](docs/getting-started.md) for prerequisites, real
providers, lanes, and troubleshooting.

### Install from npm

```bash
npx @ihsbramn/antirea run --samples license-check --matrix minimal --lanes L1 --rea fake --out results/demo
# or install the CLI
npm install -g @ihsbramn/antirea
antirea run --samples license-check --matrix minimal --lanes L1 --rea fake --out results/demo
```

The installed CLI resolves `samples/`, `protections/`, and `config/` from its
own package root, so it works from any directory. A C compiler and `make` are
still required to build samples.

The same release is mirrored to GitHub Packages (requires GitHub
authentication to install):

```bash
npm install @ihsbramn/antirea --registry=https://npm.pkg.github.com
```

## How it works

```mermaid
flowchart LR
  A["Sample + manifest"] --> B["Build -O0/-O2"]
  B --> C["Apply protection bundle"]
  C --> D["Collect evidence<br/>by lane, budgeted"]
  D --> E["Evaluate anchored facts"]
  E --> F["Score vs same-opt baseline"]
  F --> G["scorecard.json / .md<br/>+ evidence/"]
  B --> H["Baseline bundle<br/>no protections"]
  H --> F
```

More diagrams (run sequence, lane selection, fact statuses, scoring, module
dependencies): [architecture](docs/architecture.md).

## What it measures

| Status | Meaning |
| --- | --- |
| `recovered` | The expected value appears in its anchored role. |
| `contradicted` | A decoy value appears in its anchored role. |
| `missing` | The anchor was found, but neither value appears. |
| `unanchored` | The role anchor could not be located. |
| `budget_exhausted` | Collection stopped at its budget before this role. |
| `error` | The lane failed or timed out. |
| `not_applicable` | This lane cannot judge this fact. |

Headline metrics: `coverage`, `resistance`, `misinferenceRate` (`risk`),
`examinedRate`, `anchoringRate`, `stability`, and deltas against the same-opt
baseline. Full definitions: [scorecard](docs/scorecard.md).

## Analysis lanes

| Lane | Engine | Purpose |
| --- | --- | --- |
| `L0a` | REA built-ins | CI floor; structural facts only. Always runs. |
| `L0b` | pwntools / objdump / Rizin | External static text. |
| `L1` | Ghidra (Hopper/IDA/Kuna optional) | Deep static: pseudocode, strings, xrefs. |
| `L2` | Rizin debug | Real tracer; exercises anti-debug. |
| `L2b` | REA process capture (PTY) | Behavior control; never scores anti-debug. |

A lane whose engine is missing reports **`skipped` with a reason** and never
contributes zeros.

## Samples and techniques

Samples (`samples/`): `license-check`, `hash-router`, `state-machine`,
`string-table`, `integrity-guarded`, `plausible-decoy`. Each ships a manifest
of anchored facts, decoys, and a behavior oracle.

Techniques (`protections/`): `strip`, `string-encrypt`, `opaque-predicates`,
`junk-bytes`, `cff`, `integrity`, `anti-debug` — composable into bundles
(`baseline`, `minimal`, `static-hard`, `dynamic-aware`, singles and pairs).
Details, stages, and limits: [techniques](docs/techniques.md).

## Commands

| Command | What it does |
| --- | --- |
| `npm run verify` | Typecheck, full test suite, and no-binaries guard. |
| `npm run antirea -- build --sample <id> --opt=-O2` | Build one sample and check its oracle. |
| `npm run antirea -- run --samples <ids> --matrix <bundle> --lanes <lanes>` | Build, protect, analyze, and score. Adds the `baseline` bundle automatically. |
| `npm run antirea -- report --in <scorecard.json> --out <file.md>` | Re-render Markdown. |

`run` options: `--rea fake`, `--config <dir>`, `--samples-dir <dir>`,
`--repeats <n>` (default 3), `--seed <n>`, `--opt=<level>` (both `-O0` and
`-O2` by default), `--rea-command <command>`, `--out <dir>`.

Each run writes `scorecard.json`, `scorecard.md`, and per-run collected
evidence under `<out>/evidence/`.

## Repository layout

```
samples/        C programs + manifests + oracles
protections/    composable transforms + include/antirea.h
src/
  manifest.ts   manifest model and validation
  build.ts      build + oracle gate
  protections/  registry and techniques
  rea/          MCP client, collectors, fake server
  check/        anchored checkers + evaluation
  score.ts      metrics and flags
  report.ts     canonical JSON + Markdown
  cli.ts        build / run / report / verify
config/         lane and engine pins
baseline/       labeled format fixture (not a measurement)
docs/           scope, getting started, architecture, scorecard, techniques, design
```

## Safety scope

Protections are for software you own or are authorized to test, and for
education and research. This project ships **no** AV/EDR evasion, packers,
sandbox fingerprinting, or prebuilt binaries, and no bypass of DRM or access
control. Read [scope](docs/scope.md).

## Development

- `npm ci`, then `npm run verify`.
- Tests build real samples with `cc`/`make`; no mocks for the build path.
- Generated or protected binaries are never committed (enforced by
  `scripts/check-no-binaries.mjs`).
- Engine pins in `config/*.lock.json` are `unpinned` until a pinned container
  run fills them; scorecards record the environment digest so results are only
  compared at the same digest.

See [architecture](docs/architecture.md).

## License

MIT. See [LICENSE](LICENSE).
