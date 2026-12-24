# Signature fixtures for the BrowserStack Local check

Read by `scripts/lib/local-binary.test.ts`. Four throwaway Ed25519 keys (`vendor`, `other`,
`lapsed`, `revoked`, all `@example.invalid`) were made with `gpg` for these files and their private halves
deleted; nothing here is BrowserStack's. `sums` lists the SHA-256 of the text `pretend binary` and a
line feed under the real file's name.

| File | What it is |
| --- | --- |
| `good.asc` | `sums`, signed by `vendor` |
| `other-signer.asc` | `sums`, signed by `other` |
| `expired.asc` | `sums`, signed by `vendor` with a signature that ended on 2026-12-02 |
| `lapsed-signer.asc` | `sums`, signed by `lapsed`, a key that ended on 2026-12-02 |
| `revoked-signer.asc` | `sums`, signed by `revoked`, a key whose public file carries its revocation |
| `twice.asc` | `sums-twice`, which names the Linux x64 build twice, signed by `vendor` |
| `no-x64.asc` | `sums-no-x64`, which leaves the Linux x64 build out, signed by `vendor` |
