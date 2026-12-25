# ADR-0273 — A book lists the formats it is owned in, and an import may add to that list

**Date:** 2026-12-25
**Status:** accepted.
**Issue:** STACKS-50

## Decision

One book is one note and one spine, and the formats it is owned in are a list on the note: `formats: [paperback, audiobook]`. The owner asked for the list, and for visitors to see it on the picked-up book. The details below were picked while building it.

- **The values are a closed set**: `physical`, `hardback`, `paperback`, `audiobook`, `kindle`, `ebook`. Anything else is dropped when the note is read, because the list is published.
- **`addFormat` is a new adapter method, and the only one that adds to an existing list.** [ADR-0011](0011-frontmatter-ordering-and-updates.md) still holds for `updateBook`, which leaves every list alone. `addFormat` inserts one item and moves no other byte. It refuses any list that is not on one line or in `- ` lines, and any list with a comment among its items.
- **An import only reports the formats it would add.** `--add-formats` writes them. Matching is fuzzy ([ADR-0007](0007-fuzzy-book-matching.md)), and until now a wrong match cost a skip and not a wrong line in a note. A note with the same title and author goes before one that only resembles them, so an import of a book does not write to its sequel.
- **`binding` alone sets the shape on the shelf.** `formats` never does.

## Why an import does not start every list

A note with no list may be for a printed book. An import that wrote `[audiobook]` there would tell visitors that the audiobook is the only copy. So it starts a list only when the note declares a `binding`, as `[paperback, audiobook]`. Otherwise it prints the line to add by hand.

## What it costs

- Books imported from Audible before this have the `audiobook` tag and no list, so the site says nothing about their formats until somebody adds one.
- Print and audiobook in two notes stay two notes and two spines. An import that finds such a pair changes neither.
- A new format needs a code change.
