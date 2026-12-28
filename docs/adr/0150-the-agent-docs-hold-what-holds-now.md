# ADR-0150 — The agent docs hold what holds now, and the history lives in `docs/log/`

**Date:** 2026-11-12
**Status:** accepted, built in [#585](https://github.com/mephistopheles4/stacks/issues/585)
**Issue:** [#585](https://github.com/mephistopheles4/stacks/issues/585)

## Decision

The docs an agent reads at the start of a session state what holds now, and tell
how a rule came to be only where the story is itself the rule. The records in
`docs/adr/` follow the same rule
([ADR-0024](0024-decision-record-is-adrs.md)).

The history lives in `docs/log/`, and a dated log is never rewritten.

- **Each investigation is one file**, named `<date>-<slug>.md`, and nothing
  indexes the folder: the names are dated and sort themselves.
- **The unit is the whole episode.** A long one is not split into parts.
- **Text cut from an agent doc moves there verbatim**, one file per cut. The
  origin stories, issue trails and dated measurements behind the rows of
  `docs/gates.md` are in
  [`docs/log/2026-11-12-gates-history.md`](../log/2026-11-12-gates-history.md).

## Why

An agent reads these files whole at the start of every session, and each word of
how-it-came-to-be text is paid for every time. In November 2026 `docs/gates.md`
was 44,170 words, and the audit that opened #585 found history mixed into its
rules.

The episode is the unit because that was measured. When the log was first split
into files, a search of its 1,551 lines for one episode referring to another found
none. The only two references were inside one long episode, so splitting that one
is the cut that would have broken something.

## What it costs

A reader who wants the reason behind a row follows a link to a log, one step
further than before. Nothing goes red when history drifts back into an agent doc:
review alone catches it ([ADR-0201](0201-the-word-caps-are-removed.md)).

G29 checks links. A section named only in words can go stale unseen, and a gate
for that was turned down as more than the problem is worth.

## How this was decided

- **2026-08**: the log was split into one file per episode. The link gate, G29
  (`doc-links`), landed first, so that a red could be told from an old break, and
  it caught 15 links the move broke.
- **2026-11-12**: the history in the agent docs followed it, in #585.
- **2026-12-28**: the rules on the log moved here from the deleted ADR-0040, and
  the sentence that a record is never edited is gone, because the owner reversed
  it (STACKS-67).
