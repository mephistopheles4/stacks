# ADR-0101 — Thoughts ship as plain paragraphs, and anything hidden withholds the whole section

**Date:** 2026-10-09
**Status:** accepted, built in [#411](https://github.com/mephistopheles4/stacks/issues/411)
**Issue:** [#368](https://github.com/mephistopheles4/stacks/issues/368)

## Decision

The extractor turns a `## Thoughts` section into a list of plain-text
paragraphs, written to `notes/<id>.json` as `{ "paragraphs": [...] }`, with no
HTML at any stage. The page sets every string through `textContent`.

**It withholds the whole section, with a warning naming the note, when the
section holds anything Obsidian hides or the extractor cannot vouch for.** Two
records say how: only plain prose ships
([ADR-0106](0106-thoughts-ship-only-plain-prose.md)), judged on a CommonMark
parser's tokens ([ADR-0107](0107-thoughts-are-read-by-a-commonmark-parser.md)). What
an owner may write is listed in
[`docs/commands.md`](../commands.md#pnpm-deploysite--published-thoughts-and-taking-them-back).

**Two sizes withhold it too.** More than 8,000 Unicode code points of raw section
text (`MAX_SECTION_CODE_POINTS`), and a note body over 20,000
(`MAX_BODY_CODE_POINTS`), which is not read at all: the parser's time grows with the
square of some shapes, so a longer body could stall a build. Raise the second only
with a timing of those shapes. The published file has a cap of its own, 40,000
bytes.

**A withheld section's earlier file does not survive.** The publisher prunes
`notes/` to exactly the files each build wrote, so withdrawing or withholding a
section takes it off the site at the next deploy.

## Why withhold rather than strip

A strip that is slightly wrong publishes text the owner never saw on screen: a
`%%comment%%` is invisible in Obsidian, an embed names a file in the vault, and raw
HTML can hide text in reading view. Withholding fails closed. A section that does
not appear is a gap the owner notices locally from the warning; a section that
appears with a private aside in it is on a URL that may already be shared.

The cap withholds rather than cuts for the same reason: a cut would publish
part of a thought without saying so.

## Alternatives rejected

- **Render to HTML and sanitise it.** A dependency and an `innerHTML`, which the
  page avoids on purpose. If formatting ever earns its keep, it arrives as
  typed data built with `createElement`, never as HTML.
- **`remove-markdown`.** It handles none of Obsidian's extras.
- **Strip the hidden parts and ship the rest.** Publishes whatever the strip
  gets wrong.

## Consequences

- A section is all or nothing on the page. The page never shows part of one.
- The inspector's `notes-shape` rule holds the published file to exactly this
  shape and a byte cap, so a bug that bypassed the extractor's cap still fails
  the build.

## How this was decided

- **2026-10-09** — #368 stripped HTML tags and kept the text between them. The
  spec's security review made a tag withhold instead.
- **2026-12-28** — **Brought up to date** (STACKS-67). The page said the Markdown is
  stripped by hand with no new dependency, which ended with ADR-0107, and carried a
  list of withheld shapes that two later records had outgrown. The cap on the note
  body joins it, which no Thoughts record held.
