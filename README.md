# AntiRea

A benchmark-driven protection lab: build small programs with anti-reverse-engineering
protections, run [REA](https://github.com/morluto/rea) against them, and score what the
analyzer recovered, missed, or got wrong.

## Quickstart

```bash
git clone <repo> && cd antirea
npm ci
npm run verify
npm run antirea -- run --samples license-check --matrix minimal --lanes L0a --out results/demo
```

## Scope

Protections are for software you own or are authorized to test, and for
education/research. This project ships no evasions of security products and no
prebuilt binaries. See [docs/scope.md](docs/scope.md).
