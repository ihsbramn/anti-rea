# AntiRea

A benchmark-driven protection lab: build small programs with anti-reverse-engineering
protections, run [REA](https://github.com/morluto/rea) against them, and score what the
analyzer recovered, missed, or got wrong.

The product is the measurement, not a protection kit. Protections are the test
corpus; every result is scored against a ground-truth manifest, including
high-confidence-but-wrong inferences.

## Quickstart

```bash
git clone <repo> && cd antirea
npm ci
npm run verify
npm run antirea -- run --samples license-check --matrix minimal --lanes L0a --rea fake --out results/demo
```

The last command writes `results/demo/scorecard.json` and `scorecard.md`. Use a
real provider by omitting `--rea fake` (native lanes then use the pinned
`rea-agents` MCP server).

## How it works

- `samples/` — small C programs, each with a behavior oracle and a manifest of
  anchored facts and decoys.
- `protections/` — composable transforms (`strip`, `string-encrypt`,
  `opaque-predicates`, `junk-bytes`, `cff`, `integrity`, `anti-debug`).
- `harness/` (in `src/`) — drives REA over MCP across lanes L0a (built-ins),
  L0b (external static), L1 (deep static), and L2/L2b (tracer and behavior).
- Scorecards separate `resistance` from `risk`: a bundle that makes the analyzer
  confidently wrong is flagged `MISLEADING`, not credited as protection.

See [docs/scorecard.md](docs/scorecard.md) for metric definitions and
[docs/techniques.md](docs/techniques.md) for each technique's stage, purpose,
and limits.

## Scope

Protections are for software you own or are authorized to test, and for
education/research. This project ships no evasions of security products and no
prebuilt binaries. See [docs/scope.md](docs/scope.md).
