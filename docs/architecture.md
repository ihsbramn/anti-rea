# Architecture

AntiRea is a pipeline over explicit, inspectable steps. Each stage leaves a
record, and any stage can refuse rather than guess.

```
manifest + source
      │
      ▼
 build (make, -O0/-O2) ──► oracle gate (program still behaves)
      │
      ▼
 apply bundle (source transforms, then post-build transforms)
      │
      ▼
 collect evidence by lane (budgeted, anchored)
      │
      ▼
 evaluate facts (recovered / contradicted / missing / unanchored / …)
      │
      ▼
 score rows (coverage, risk, examined, stability, deltas)
      │
      ▼
 scorecard.json + scorecard.md + evidence/
```

## Modules

| Path | Responsibility |
| --- | --- |
| `src/types.ts` | Shared vocabulary. Every module imports it; nothing redeclares it. |
| `src/manifest.ts` | Loads and validates sample manifests. Anchors are required except for structural facts. |
| `src/build.ts` | Builds a sample, hashes its source tree, runs the oracle. |
| `src/protections/registry.ts` | Resolves bundles, orders source before post-build, verifies the oracle after all transforms. |
| `src/protections/techniques/*` | Independent, composable transforms. |
| `src/rea/client.ts` | MCP stdio client, timeouts, capability probe, error mapping. |
| `src/rea/collectL0a.ts` … `collectL2b.ts` | Lane collectors. They return a `Corpus`, never a score. |
| `src/rea/fakeServer.ts` | Declarative fake REA server for offline runs and tests. |
| `src/check/checkers.ts` | Anchored matching (constants, literals, structural facts). |
| `src/check/evaluate.ts` | Status rules, including budget and anchoring semantics. |
| `src/score.ts` | Aggregates runs into metrics and flags. |
| `src/report.ts` | Canonical JSON (sorted keys) and deterministic Markdown. |
| `src/cli.ts` | `build`, `run`, `report`, `verify`. |

## Anchoring

Analyzer output has no reliable notion of "the role this value plays", so each
fact declares a **role anchor**: a unique string compiled into the same
function. Collectors locate it (string search, xrefs, or text windowing) and
scope judging to what surrounds it.

An anchor that cannot be found is `unanchored` — never `missing` — and a row
with too many unanchored facts is `INCONCLUSIVE`. A transform that destroys an
anchor fails the technique's tests.

## Budgets

L1 collection is bounded by `maxProcedures` and `maxBytes`. Both are checked
before and during discovery; hitting either yields `budget_exhausted`, which is
excluded from coverage and lowers `examinedRate`. Exhaustion can therefore
never look like resistance.

## Lanes and availability

`config/lanes.yaml` describes required tools. The CLI probes capabilities
before collecting; an explicitly unavailable engine skips the lane with a
reason. Trial-and-error capability errors from collectors are also recorded as
`skipped`. Skipped runs are listed separately and contribute no score.

## Determinism

- Source-stage transforms consume a seed (`--seed`); string-encrypt and opaque
  predicates are seeded.
- The same seed and inputs produce byte-identical artifacts; tests assert this.
- Scorecard JSON uses recursively sorted keys, so equal inputs serialize
  byte-identically.

## Evidence retention

Every run writes its collected corpus (anchor scopes, full text, byte counts,
exhaustion, limitations) under `<out>/evidence/`. This is the harness's
evidence record; it is deliberately separate from REA's own Evidence bundles.

## Provenance

`config/engines.lock.json` and `config/rea.lock.json` feed the environment
digest stamped into every scorecard. While pins read `unpinned`, the digest is
explicitly unpinned and cross-machine comparison is not meaningful. The
manifest `source_sha256` is enforced when it contains a real digest.
