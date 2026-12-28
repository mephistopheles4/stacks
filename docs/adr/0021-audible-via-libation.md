# Audible, through a Libation export

The one import source is an Audible library export produced by Libation, mapped into the vault by a source-specific mapper over a source-agnostic `importBooks`.

`Account` and `Description` are never imported — the first is an email address, the second is somebody else's marketing copy.

## How this was decided

*The entries of July and August 2026 come from the Decision Log this repository kept then, newest last; some are shortened.*

- **2026-07-31** — **The import source is Audible, through Libation's JSON export**, which the owner had in hand. The gate's real content — dedupe by ISBN then normalised title+author, and a re-run that adds nothing — is met and tested either way. Only the mapper is source-specific.

- **2026-07-31** — **`BookInput.extra` carries keys outside the frontmatter contract.** The parser has always tolerated extra keys (invariant 5), but the *writer* silently dropped them, so an import could not keep the narrator, ASIN and runtime it found. Contract keys always win, so an import cannot smuggle in a different `title` through the side door.

- **2026-07-31** — **`Account` and `Description` are never imported.** The first is the owner's email address; the second is the publisher's marketing copy — someone else's text. Tested by asserting neither appears anywhere in the mapped output.

- **2026-07-31** — **`DateAdded` used as `finished`, on the owner's instruction.** The export has no date-finished field at all. It turned out to vary per book rather than being one scan timestamp, so it is a reasonable proxy for reading order — but it is still the date a book entered the Audible library, not the date it was finished.

- **2026-12-28** — **The other import the brief planned, from Audiobookshelf, is dropped.** The owner decided it (STACKS-67).
