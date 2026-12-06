# ADR-0208 — A published cover holds only listed segments and chunks

**Date:** 2026-12-05
**Status:** accepted, as the lead session's pick, flagged for the owner's review.
**Issue:** STACKS-15

## Decision

`unlistedContent` in `packages/core/src/covers/cover-bytes.ts` walks a cover's JPEG segments, PNG chunks or WebP chunks against an allowlist. It returns each kind it finds that is not on the list, in words and never by a byte from the file. Two callers use it:

- **The stage.** `stageCover` in `packages/core/src/publish.ts` copies a cover of 512px or less byte for byte only when the walk finds nothing. Any other cover is re-encoded, with `rotate()` applying an EXIF orientation first. A cover the walk cannot read to its end, one in another format, or one sharp cannot read is not staged: it is counted in `coversMissing`, and the build warns `stacks: cover <file> not staged: <reason>` without printing the error. The held stage gives such a cover no held copy either.
- **The inspector.** `cover-metadata` and `held-metadata` (G20) report the union of sharp's five kinds and the walk's. `hasJpegComment` is retired into the walk.

Listed: for JPEG, SOFn, DHT, DQT, DAC, DRI, DNL, SOS, an ICC profile in APP2, an `Adobe` APP14, and a 16-byte JFIF APP0 announcing no thumbnail. For PNG, `IHDR PLTE IDAT IEND tRNS cHRM gAMA iCCP sBIT sRGB cICP pHYs bKGD`. For WebP, `VP8X ICCP ALPH VP8 VP8L`, with the RIFF size matching the file. Every file ends at its format's end.

## Why

A cover within the shelf cap was copied byte for byte, so a cover the owner photographed reached the site with whatever the camera wrote, location included. #603 made the inspector refuse the five kinds sharp reports and a JPEG comment, so the deploy stopped instead of shipping, but the cover never reached the site clean. A denylist only ever refuses what someone thought of. An allowlist refuses a kind nobody thought of, for the reason `private:` fails closed.

## Alternatives

- **More denylist entries.** Each new kind (a thumbnail, an MPF index, trailing bytes) would need its own entry.
- **Re-encode every small cover.** This closes every residual below, at the cost of G15's byte-copy pin and one more lossy generation for every clean provider cover. To switch, the owner says "re-encode always".

## What it costs

A provider cover carrying a harmless unlisted segment is re-encoded once, at quality 90 and 4:4:4. A cover the walk cannot vouch for now draws as a missing cover instead of stopping the deploy. Wrongly missing is visible in a second. Wrongly shipped cannot be called back.

The walk reads each segment's kind and length, never what a listed one holds, nor the order segments come in. Four things still pass:

- text inside an ICC profile, accepted as colour data, as `held-metadata` already did;
- bytes inside compressed picture data;
- slack inside a listed segment or chunk whose length the walk does not pin: JPEG's APP14, DQT, DHT, DAC and DNL; PNG's fixed-size chunks (`pHYs`, `gAMA`, `sRGB`, `cHRM`, `cICP`, `sBIT`, `bKGD`) and the tail of `iCCP`'s compressed profile; WebP's `ALPH` and `VP8L` tails;
- a second frame or image chunk repeated inside listed structure.

No camera or editor writes the last three. A crafted provider file is the threat model's accepted "Provider bytes are trusted".
