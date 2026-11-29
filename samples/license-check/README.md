# license-check

A small program that accepts a license key with `--key <hex>` and prints
`license ok` when the key matches the expected value, `license invalid`
otherwise.

The key is compared in a dedicated function that also holds the role anchor
`ANTIREA_ANCHOR_license_check_key`, so analyzers can be scored on whether they
recover the correct constant for the key comparison (and on whether they
confidently assert the near-miss decoy instead).
