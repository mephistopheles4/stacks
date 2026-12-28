# ADR-0115 — The repository ships no posting tool

**Date:** 2026-10-17
**Status:** accepted, built in [#461](https://github.com/mephistopheles4/stacks/issues/461)
**Issue:** [#461](https://github.com/mephistopheles4/stacks/issues/461)

## Decision

This repository carries no tool for posting prose to GitHub, and `AGENTS.md`
names none. [`docs/agents/issue-tracker.md`](../agents/issue-tracker.md) says how
to post: issues and comments go to Linear through its connector, a pull request
is opened with plain `gh` and a body file, and prose is written unwrapped, with
full URLs.

## Why

Two tools gave opposite instructions. `AGENTS.md` sent every agent to
`scripts/gh-post.ts`, while the owner's own sessions run under a separate working
agreement, the pact, which sends them to the pact's own poster, and in practice
the pact won.

The owner's reason, in their words: *"I think that agent MD shouldn't refer to
the poster at all. The pact is the one directing agents to use the poster. The
pact is closing the gap that I discovered on stacks. So now that it's closed on
the pact, we could remove it from stacks. If someone else has the same gap, they
could install the pact."*

A posting tool is how agents work, not part of the product, so this repository
does not carry one.

## Why prose is written unwrapped

Prose hard-wrapped at 80 columns, the style of the files under `docs/`, posts
byte-identical to GitHub and still renders as ragged broken lines, because GitHub
turns on hard line breaks in a body. A repository-relative link works in a file
and is dead in a body. Fourteen issues went out wrapped, and all fourteen read
back as identical, so a read-back does not catch it. The files under `docs/` stay
wrapped: the two conventions are opposite on purpose.

## What is given up

- **Nothing here rewrites or refuses a wrapped body.** The retired tool joined
  wrapped paragraphs and made relative links absolute. The convention in
  `docs/agents/issue-tracker.md` is the only guard in this repository, and
  [`docs/gates.md`](../gates.md#not-gated-deliberately) says why no gate can be
  one.
- **The check of a pull request's title and body before it is created** is not
  lost. `scripts/check-pr.ts` runs the same function by hand before
  `gh pr create`, and G55 (`pr-conventions`) still refuses a bad one on the pull
  request.

## Consequences

- A contributor or agent without the pact posts a pull request with `gh` and a
  body file, and owns the read-back. The six traps of doing it by hand, recorded
  on [#220](https://github.com/mephistopheles4/stacks/issues/220), still apply to
  them.

## How this was decided

- **2026-08-26**: `scripts/gh-post.ts` rewrote prose before posting it, at the
  cost that what you typed was not what got posted.
- **2026-10-17**: the tool was retired, on the owner's words above.
- **2026-12-28**: the reason for writing unwrapped moved here from the deleted
  ADR-0078 (STACKS-67). A promise about the pact's own poster is cut: it belongs
  to that repository.
