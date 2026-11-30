# Protection techniques

Each technique is independent and composable. Source-stage techniques are
compile-time defines consumed by `protections/include/antirea.h` at opt-in call
sites; post-build techniques modify the built artifact. Every technique must
preserve the sample's behavior oracle and its role anchors.

## strip

Post-build. Removes local symbols (`strip -x` on Mach-O, `--strip-all` on ELF),
so function and variable names disappear from analyzer output. It does not hide
code, strings, or structure; it only removes the name layer.

## string-encrypt

Source-stage. Rewrites `ANTIREA_STR("...")` invocations in a working copy into
seeded XOR-encrypted byte arrays plus a runtime decode. Literals beginning
`ANTIREA_ANCHOR_` are exempt so role scoping survives. The decode is marked
`volatile`; without that, the optimizer folds it and the plaintext reappears.

## opaque-predicates

Source-stage. Enables `ANTIREA_OPAQUE()`, a volatile-dependent branch that the
optimizer cannot constant-fold. Its constant is derived from the run seed, so
different seeds produce different binaries and the same seed reproduces. It
does not change the program's observable behavior.

## junk-bytes

Source-stage (v1). Enables `ANTIREA_JUNK()`, a branch over eight `0xff` bytes.
The bytes are never executed but sit in the instruction stream for a
disassembler to misparse. Post-build Mach-O patching is deferred to v2 because
safe in-place `__text` editing needs a Mach-O parser.

## cff

Source-stage (v1). Enables `ANTIREA_FLATTEN(block)`, which wraps a block in a
two-state dispatch loop. Only samples that opt in (currently `state-machine`)
are affected, and the per-sample scorecard exposes that. A full LLVM pass is v2.

## integrity

Source-stage. Enables `ANTIREA_INTEGRITY`, an additional self-check in
`integrity-guarded` that reads a blob's first byte through a `volatile` guard
(so the check survives `-O2`). A modified blob prints `tampered`. It reports,
never evades.

## anti-debug

Source-stage. Enables `ANTIREA_ANTIDEBUG`, which adds a tracer check
(`P_TRACED` via `sysctl` on macOS, `TracerPid` in `/proc/self/status` on Linux)
and prints `tracer detected`. `ANTIREA_FAKE_TRACER=1` is a deterministic test
hook for the branch; it does not alter detection otherwise.
