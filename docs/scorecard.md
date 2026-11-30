# Scorecard

A scorecard reports, for each `(sample, bundle, lane)`, what REA recovered,
missed, or got wrong. It is written as `scorecard.json` (canonical key order)
and `scorecard.md` by `antirea run`.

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

Computed over `scorable = total - error - budget_exhausted - unanchored - not_applicable`.

| Metric | Definition |
| --- | --- |
| `anchoringRate` | `(total - not_applicable - unanchored) / (total - not_applicable)`, or `null`. |
| `coverage` | `recovered / scorable`. |
| `misinferenceRate` | `contradicted / scorable`. |
| `missRate` | `missing / scorable`. |
| `unresolvedFacts` | `missing + unanchored`. |
| `limitationsCount` | Sum of Evidence `limitations` reported by REA. |
| `stability` | Fraction of facts whose status agrees across repeats. |
| `resistance` | `1 - coverage` (higher means harder to analyze). |
| `risk` | `misinferenceRate` (higher means the analyzer is wrong more often). |

## Flags

- `MISLEADING` — `risk > 0`: the bundle did not just block analysis, it produced
  a false role value.
- `INCONCLUSIVE` — `anchoringRate < 0.9` or `null`: too many roles could not be
  located for the row to be trusted.

## Comparability

Every scorecard records an environment digest (engine versions, pinned REA
build, container image) and the REA version. Two scorecards are comparable only
at the same digest. SKIPPED lanes are listed separately and never contribute
zeros.
