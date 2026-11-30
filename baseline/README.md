# Baseline scorecard

**This file is a format and determinism fixture, not a measurement.** It was
generated with `--rea fake` on a development host that has no analysis provider
and no pinned container.

Before any resistance number is published, regenerate it with the pinned
container and real providers:

```bash
npx antirea run --samples license-check --matrix minimal --lanes L1 --out baseline
```

The scorecard's environment digest is `sha256:unpinned` until
`config/engines.lock.json` and `config/rea.lock.json` contain real versions and
digests.
