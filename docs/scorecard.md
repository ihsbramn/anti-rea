# Scorecard

A scorecard reports, for each `(sample, bundle, lane, optimization level)`, what
REA recovered, missed, or got wrong. It is written as `scorecard.json` (canonical
key order) and `scorecard.md` by `antirea run`.

## Fact statuses

| Status | Meaning |
| --- | --- |
| `recovered` | The fact's value is present in its anchored role. |
| `contradicted` | A decoy value is present in its anchored role. |
| `missing` | The anchor was found but neither the fact nor a decoy appears. |
| `unanchored` | The role anchor could not be located, so the role cannot be judged. |
| `budget_exhausted` | Collection stopped at its budget before the anchor was examined. |
| `error` | The lane failed or timed out. |
| `not_applicable` | This lane cannot judge this fact (e.g. text facts on L0a). |

## Metrics

`scorable = total - error - budget_exhausted - unanchored - not_applicable`.
`judgeable = total - not_applicable - budget_exhausted - error`.
`examinedBase = total - not_applicable`.

| Metric | Definition |
| --- | --- |
| `anchoringRate` | `(judgeable - unanchored) / judgeable`, or `null`. |
| `examinedRate` | `scorable / examinedBase`, or `null`. Budget exhaustion and errors lower it. |
| `coverage` | `recovered / scorable`, or `null` when nothing was scorable. |
| `misinferenceRate` | `contradicted / scorable`, or `null`. |
| `missRate` | `missing / scorable`, or `null`. |
| `resistance` | `1 - coverage`, or `null`. |
| `risk` | `misinferenceRate`. |
| `coverageDelta` | `coverage - baseline.coverage` for the same sample/lane/optimization, or `null`. |
| `resistanceDelta` | `resistance - baseline.resistance`, or `null`. |
| `unresolvedFacts` | `missing + unanchored`. |
| `limitationsCount` | Sum of Evidence `limitations` entries REA reported. |
| `stability` | Fact-status agreement across repeats; `null` when fewer than two runs. |
| `metrics` | Summed `wallMs`, `toolCalls`, and `resultBytes` for the row. |

Every row is reported per optimization level (`-O0` and `-O2` by default), and
`coverageDelta`/`resistanceDelta` compare against the `baseline` bundle at the
same level. `resistance` alone is absolute; the delta is the technique's effect.

## Flags

- `MISLEADING` — `risk > 0`: the bundle did not just block analysis, it produced
  a false role value.
- `INCONCLUSIVE` — the row cannot be trusted: `anchoringRate < 0.9`,
  `examinedRate < 0.9`, or `coverage` is `null`. Budget exhaustion therefore
  cannot masquerade as resistance.

## Comparability

Every scorecard records `meta` (seed, repeats, optimization levels, budgets), an
environment digest (engine versions, pinned REA build, container image), and the
REA version. Two scorecards are comparable only at the same digest. With
`config/engines.lock.json` marked `unpinned`, the digest is explicitly
unpinned; regenerate it in the pinned container before publishing numbers.
Skipped lanes are listed separately and never contribute zeros.
