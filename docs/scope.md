# Scope and authorized use

AntiRea is a research and education benchmark. It exists to measure how much
common anti-reverse-engineering techniques frustrate analysis, and when they make
analysis confidently wrong.

## Allowed

- Protecting software you own or are authorized to test.
- Security research, teaching, and producing reproducible measurements.
- Adding new samples, techniques, and analysis lanes.

## Not allowed

- AV/EDR evasion, packers or crypters, sandbox/VM fingerprinting for evasion.
- Credential theft, malware delivery, or defeating controls on systems you do not own.
- Bypassing DRM, anti-cheat, or access control (this project is the protection side,
  not the bypass side).

Safety scope: protections for software you own or are authorized to test; no
AV/EDR evasion, packers, or sandbox fingerprinting; no committed binaries.

## Repository rules

- Sample programs print their observations (for example `tracer detected`); they do
  not attempt to evade or attack the analyzer.
- Built binaries and protected artifacts are never committed. Protections run from
  source in CI.
- Every engine version that can affect a score is pinned and recorded in the
  scorecard's environment digest.
