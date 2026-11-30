# integrity-guarded

Verifies a self-checksum and reports whether the process is being traced. It
prints `integrity ok`, `tampered`, or `tracer detected`; it does not try to
evade anything. The guard function holds the anchor
`ANTIREA_ANCHOR_integrity_guard`.
