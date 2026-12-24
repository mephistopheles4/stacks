# Signature fixtures for the BrowserStack Local check

Read by `scripts/lib/browserstack-local.test.ts`. Three throwaway Ed25519 keys (`vendor`, `other`,
`lapsed`, all `@example.invalid`) were made with `gpg` for these files and their private halves
deleted; nothing here is BrowserStack's. `sums` lists the SHA-256 of the text `pretend binary` and a
line feed under the real file's name.

| File | What it is |
| --- | --- |
| `good.asc` | `sums`, signed by `vendor` |
| `other-signer.asc` | `sums`, signed by `other` |
| `expired.asc` | `sums`, signed by `vendor` with a signature that ended on 2026-12-02 |
| `lapsed-signer.asc` | `sums`, signed by `lapsed`, a key that ended on 2026-12-02 |
| `no-x64.asc` | `sums-no-x64`, which leaves the Linux x64 build out, signed by `vendor` |
