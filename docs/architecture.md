# Architecture

AntiRea is a pipeline over explicit, inspectable steps. Each stage leaves a
record, and any stage can refuse rather than guess.

```mermaid
flowchart TD
  M["Sample source + manifest"] --> B["Build at -O0 and -O2"]
  B --> O{"Oracle passes?"}
  O -- no --> X["Reject transform"]
  O -- yes --> P["Apply protection bundle"]
  P --> L["Select analysis lane"]
  L --> C["Collect evidence<br/>anchored + budgeted"]
  C --> E["Evaluate facts"]
  E --> S["Score rows"]
  S --> R["scorecard.json / scorecard.md / evidence/"]
  B --> BASE["Baseline bundle<br/>no protections"]
  BASE --> S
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

```mermaid
flowchart LR
  T["types.ts"] --> MAN["manifest.ts"]
  MAN --> BUILD["build.ts"]
  BUILD --> PROT["protections/registry.ts"]
  PROT --> CLI["cli.ts"]
  REA["rea/client.ts"] --> COLLECT["rea/collect*.ts"]
  PROT --> COLLECT
  COLLECT --> CHECK["check/evaluate.ts"]
  CHECK --> SCORE["score.ts"]
  SCORE --> REPORT["report.ts"]
  REPORT --> CLI
```

## One run, step by step

```mermaid
sequenceDiagram
  participant CLI as AntiRea CLI
  participant B as Builder
  participant REA as REA MCP server
  participant P as Provider (Ghidra, Rizin, ...)

  CLI->>B: build sample + apply bundle
  B-->>CLI: artifact + oracle result
  CLI->>REA: probe capabilities (binary_session)
  REA-->>CLI: capability map
  alt engine unavailable
    CLI-->>CLI: record skipped(reason)
  else available
    CLI->>REA: open_binary { path }
    REA->>P: launch or attach engine
    CLI->>REA: search_strings(anchor)
    REA-->>CLI: matches
    CLI->>REA: xrefs(address)
    REA-->>CLI: referencing procedures
    CLI->>REA: analyze_function(procedure, summary)
    REA-->>CLI: pseudocode, limitations
    CLI->>REA: close_binary
    CLI-->>CLI: evaluate facts, score, write evidence
  end
```

## Lane selection and budgets

```mermaid
flowchart LR
  A["Run spec"] --> P{"Probe capability"}
  P -- unavailable --> S["skipped + reason"]
  P -- available / unknown --> L{"Lane"}
  L -- L0a --> A1["Built-in inspectors"]
  L -- L0b --> A2["layout / objdump / rizin"]
  L -- L1 --> A3["open_binary → search_strings → xrefs → analyze_function"]
  L -- L2 --> A4["Rizin debug session (tracer)"]
  L -- L2b --> A5["PTY capture (no tracer)"]
  A1 --> C["Corpus"]
  A2 --> C
  A3 --> C
  A4 --> C
  A5 --> C
  C --> E["Evaluate + score"]
```

## Fact statuses

```mermaid
stateDiagram-v2
  state "recovered" as Recovered
  state "contradicted" as Contradicted
  state "missing" as Missing
  state "unanchored" as Unanchored
  state "budget_exhausted" as Budget
  state "error" as Error
  state "not_applicable" as NA

  [*] --> Judged: anchor found
  [*] --> Unanchored: anchor not found
  [*] --> Budget: budget hit first
  [*] --> Error: lane failed
  [*] --> NA: lane cannot judge

  Judged --> Recovered: fact value in role
  Judged --> Contradicted: decoy value in role
  Judged --> Missing: neither
```

## Scoring

```mermaid
flowchart TD
  F["Facts in this row"] --> X{"Status"}
  X -- recovered / contradicted / missing --> SC["scorable"]
  X -- unanchored / budget_exhausted / error / not_applicable --> U["excluded from coverage"]
  SC --> CV["coverage = recovered / scorable"]
  SC --> MR["risk = contradicted / scorable"]
  SC --> EXAM["examinedRate = scorable / (total - not_applicable)"]
  CV --> RES["resistance = 1 - coverage"]
  CV --> DELTA["delta vs baseline at same -O level"]
  MR --> FLAGS{"Flags"}
  EXAM --> FLAGS
  RES --> FLAGS
  FLAGS -- risk > 0 --> MIS["MISLEADING"]
  FLAGS -- anchoring or examined < 0.9, or no coverage --> INC["INCONCLUSIVE"]
```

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
`skipped`. Skipped runs are listed separately and contribute no score. The
analyzer itself is any REA-compatible MCP server; the default command is in
`config/rea.lock.json` and can be replaced per run with `--rea-command`.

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
