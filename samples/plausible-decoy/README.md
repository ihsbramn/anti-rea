# plausible-decoy

Compares an argument against `0x1234` and prints `match` or `no match`. The
near-miss `0x1235` is deliberately absent, so an analyzer that reports it has
hallucinated rather than misread. The comparison function holds the anchor
`ANTIREA_ANCHOR_plausible_decoy_match`.
