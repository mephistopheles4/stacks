# Cover provenance comes from the bytes, and all of it is re-hosted knowingly

`cover_source` records which provider a cover's bytes came from, taken from the URL actually downloaded — not from whichever provider answered the metadata lookup, because the two routinely differ and it is the bytes whose terms apply. Absent and `unknown` mean different things, and an unrecognised value is dropped rather than kept. **It is provenance and never a permission**: `publish.ts` does not read it, and every cover ships whatever its source. What it buys is precision: if a provider asks for its art to come down, the answer can be that provider's covers and not all of them.

The deployed shelf re-hosts every cover it has, honouring takedown requests. That is a decision made against a measurement, which showed that the strict "Open Library only" policy would have cost most of the covers. Holding back one provider's covers would be stricter than what is done for Apple's, whose terms are the least clear, on no evidence.

## How this was decided

*The entries of July and August 2026 come from the Decision Log this repository kept then, newest last; some are shortened.*

- **2026-07-31** — **`cover_source` is derived from the URL downloaded, not from the provider that answered the lookup.** The metadata layer completes one provider's record from another's, so the two routinely differ — and it is the bytes whose terms apply. Parsed through an allowlist: an unrecognised value is dropped rather than kept, because a typo must not read as a permission.

- **2026-07-31** — **Provenance is recorded now; the provider policy is not enforced yet.** Every cover cached before `cover_source` existed has none, so dropping unattributed covers would empty the shelf. Record going forward, decide the backfill, then enforce.

- **2026-08-01** — **Measured the vault before deciding the policy, and the measurement decided it.** Most covers were Apple's, a few were Open Library's and none were Google's. Every Open Library cover is exactly 500px tall — the cap on its `-L.jpg` — and everything else is 778–2400px wide, which is the Apple rewrite. Google contributed nothing, which is consistent with Apple having been added to replace its ~128px thumbnails. So "re-host Open Library only" would have left most books with a generated cover, trading away exactly the cover quality Apple was added for. The strict policy was affordable in the abstract and not in this vault.

- **2026-08-01** — **Re-hosting all cover art on the deployed site, knowingly, and honouring takedowns.** Owner's call, made against that measurement. Google's terms bar permanent copies of API content and Apple conditions promotional content on a store badge linking to a purchase page — so this is outside both, for a personal non-commercial shelf where the realistic worst case is a takedown request, which the terms themselves make the remedy. Recorded here rather than left implicit, because an undocumented decision is indistinguishable from an oversight. A book with an `apple_track_id` links to its Apple Books page today, but that link is not Apple's store badge, so it does not meet that condition.

- **2026-08-01** — **`stacks covers --backfill` infers provenance from image dimensions, and says so.** A command rather than a one-off script: anyone who used this tool before `cover_source` existed has the same vault full of unattributed covers, and a script nobody can re-run or review is barely better than doing it by hand. It only writes a key that is absent, so an observation recorded at download time always beats the guess; it writes `unknown` when the shape is not diagnostic, because "looked and could not tell" is a different and truer statement than the key being missing; and it prints that the values were inferred, since that fact will outlive anyone's memory of the run.

- **2026-12-28** — **That the key is never a permission is said here**, taken from the deleted record on O'Reilly. An entry on the painted shelf shadows went: it was not about covers, and its reasoning is beside the painters in `contact-shadow.ts` (STACKS-67).
