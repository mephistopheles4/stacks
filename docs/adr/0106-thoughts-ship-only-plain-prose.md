# ADR-0106 — Thoughts ship only plain prose; any other shape withholds the section

**Date:** 2026-10-10
**Status:** accepted, built in [#411](https://github.com/mephistopheles4/stacks/issues/411)
**Issue:** [#411](https://github.com/mephistopheles4/stacks/issues/411)

## Decision

The `## Thoughts` extractor ships a section only when every part of it is
**plain prose**. The parts are a CommonMark parser's tokens
([ADR-0107](0107-thoughts-are-read-by-a-commonmark-parser.md)), and these ship:

- paragraphs, with single line breaks kept;
- one level of list (`-`, `*`, `+`, `1.`), its marks kept, where an item may hold
  more than one paragraph;
- `###` and deeper subheadings, their hashes stripped;
- a thematic break;
- the inline marks that flatten to their text: emphasis, strikethrough, highlight,
  wikilinks, Markdown links and backslash escapes. Tags ship as written, and block
  ids are dropped.

**Any other shape withholds the whole section**, with a warning that names the
note and never quotes it. What an owner is most likely to meet is listed in
[`docs/commands.md`](../commands.md#pnpm-deploysite--published-thoughts-and-taking-them-back),
and every rule is in `packages/core/src/adapters/thoughts-section.ts`. Three are easy
to get wrong. A link or footnote definition, `[x]: …`, withholds wherever it sits in
the section. Two `$` anywhere in the section withhold it, escaped or not, since
they may be math. A lone backtick, a single `$` and `]:` in running text ship,
because they open nothing.

## Why an allowlist

CommonMark builds structure inside containers — quotes, callouts, list items. While
the extractor's rules were a list of shapes to refuse, each round of #411's review
found a shape the list did not name:

- round 1, a lone carriage return hiding `## Notes`, so the private remainder
  shipped (reproduced through a public build);
- round 2, a link definition inside a quote or list item, which reading view
  hides and the extractor shipped (reproduced through a public build), and a
  query block inside a callout, which reading view renders and whose source
  shipped.

A denylist of hidden shapes does not close; an allowlist of shown shapes does.
It is invariant 2's own principle — *an allowlist and never a denylist, for the
same reason `private:` fails closed* — applied one level down, to the shapes
inside the one section that ships.

## Cost

Thoughts written with a quote, a callout, a nested list, code or math do not
publish; the owner sees the warning and can rewrite the section.

**Cheap to reverse**: a shape can join the allowlist later, one at a time, each
with an extractor test that plants the canary where a misread would leak it.
Widening is the direction that publishes more, so each step needs its own case.

## Alternatives rejected

- **Keep patching shapes.** Each round of review found another; nothing
  suggested the next would be the last.
- **Strip container markers and re-run each check per line.** Still a denylist,
  with the nesting rules of CommonMark to reproduce by hand.

## Consequences

- The inspector's `notes-shape` backstop refuses any tag start beside the
  comment markers, and a file that is not byte for byte what the writer emits.

## How this was decided

- **2026-10-10** — Two of #368's rules went: one removed `>` and shipped the quote,
  the other shipped a callout as reading view shows it. Both shapes withhold.
- **2026-12-28** — **Brought up to date** (STACKS-67). The page described the rule as
  a scan of lines and rejected a CommonMark parser, which ADR-0107 then adopted. Its
  list of withheld shapes was short of today's, and wrong on a lone backtick, `]:`
  and a second paragraph in a list item, so it is now a pointer.
