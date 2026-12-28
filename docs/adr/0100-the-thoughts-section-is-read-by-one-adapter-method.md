# ADR-0100 — The Thoughts section is read by one adapter method

**Date:** 2026-10-09
**Status:** accepted, built in [#411](https://github.com/mephistopheles4/stacks/issues/411)
**Issue:** [#366](https://github.com/mephistopheles4/stacks/issues/366), [#372](https://github.com/mephistopheles4/stacks/issues/372)

## Decision

`VaultAdapter` has one method, `readPublicSection(sourcePath)`, that reads one
note, finds its `## Thoughts` section, and returns that section as plain
paragraphs, or nothing. **It is the only method that returns text from below the
frontmatter**, as `insertBodySection` is the only one that writes there.

- **Only the publisher calls it.** It is never a `BookRecord` field, so
  `library.json` cannot carry the text by construction: the type has nowhere
  to put it.
- **The rest of the body never leaves the adapter.** The method returns the
  matched section and nothing else, so no code downstream ever holds the
  private remainder.
- **The publisher writes the same notes in both of its modes**, public and local:
  one `notes/<id>.json` for each book a public build would publish. No command runs
  the local mode, only tests do. A plain `stacks build` writes `library.json` alone
  and stages no notes.
- **The section boundary fails closed.** The heading is `## Thoughts`, exact and
  case-sensitive, and the section ends at the next level 1 or 2 heading or the end
  of the note. Two `Thoughts` headings ship nothing, and a setext heading that ends
  the section withholds it. Where headings are is the parser's answer
  ([ADR-0107](0107-thoughts-are-read-by-a-commonmark-parser.md)). A `%%`, a `$$` or a
  run of three backticks or tildes anywhere from the start of the body to the
  section's end withholds it, and so does HTML above it: each is a place where
  Obsidian may draw the boundary elsewhere.

## Why in the adapter

[ADR-0014](0014-invariant-2-splits.md) already said the extraction happens in
the adapter, and why: a filter applied downstream makes any bug in the chain a
leak, while an adapter that never returns the remainder leaves nothing to leak.
This record makes that a contract: a named method with one caller.

## Why both modes write the same notes

A local build that showed more than a public one would let the owner judge the
shelf on text a visitor never sees. It would also make the split gate assert
opposite things in its two halves, and leave a local staging folder holding the
one kind of file the inspector cannot tell apart from a leak.

**The cost:** a `private: true` book's Thoughts appear on no shelf, the
owner's own included. Private still means "not published", and the book still
stands on a local shelf; picking it up shows the book's other lines.

## Alternatives rejected

- **Return the body from `listBooks` and filter it in the publisher.** The
  leak-anywhere-in-the-chain shape ADR-0014 rejected.
- **A frontmatter key or a `BookRecord` field.** Puts note text one
  `keyIfPresent` away from `library.json`.
- **A local build that ships every book's Thoughts, private ones included.**
  See above.

## Consequences

- G1 (`adapter-boundary`) holds the rule that only `adapters/` reads the vault.
- G2 (`public-build`) asserts the split in both of `publish()`'s modes.

## How this was decided

- **2026-12-28** — **Brought up to date** (STACKS-67). The page said a local
  `stacks build` emits the notes files too, which no command does, and described the
  boundary as a line scan found it, before the parser.
