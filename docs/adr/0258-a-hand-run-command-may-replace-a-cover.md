# ADR-0258 — A hand-run command may replace a cover, one yes at a time

**Date:** 2026-12-24
**Status:** accepted.
**Issue:** STACKS-16

## Decision

`pnpm stacks covers --bigger` replaces an existing cover file in the vault. Until now every command only filled what was missing. The owner decided it: it may replace a file, with a preview first and a copy of the old file kept.

- **Each swap needs its own yes.** The command shows the old and new cover on a local page, then asks about that book. There is no "yes to all", and with no terminal it asks nothing and writes nothing.
- **The file keeps its name.** The note's `cover:` line and the picture embedded in its body go on working, and the body is never written. Art in another format is converted before it is shown.
- **The old file goes to `Library/covers/replaced/`**, with a record of what the note said. A build uses only the file name in `cover:`, directly in `covers/`, so it cannot reach that folder.
- **`cover_source` reads `unknown` while the file is being replaced.** A swap cut off at any point then says less than it could, never something false. `covers --undo <title>` puts the old cover back from there, or after a finished swap.

## Why not `enrich`

`enrich` never overwrites (G32), and that is what makes it safe over a whole vault. Its lookup also keeps Open Library's cover when there is one, and that cover is at most 500 px, so the books this command is for are the ones it would never improve. This command asks Apple Books and Google Books directly.

## What it costs

- No code can tell two editions of one book apart. The same-book check keeps other books out; only the owner's look keeps another edition out.
- The title and author, and the ISBN when there is one, of each book with a small cover go to Apple and Google, private books included, as with `enrich`.
- Kept files are never deleted by the command. Deleting `replaced/` by hand loses only the undo.
