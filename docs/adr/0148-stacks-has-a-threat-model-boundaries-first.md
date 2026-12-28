# ADR-0148 — Stacks has a threat model, boundaries first

**Date:** 2026-11-12
**Status:** accepted, built in [#584](https://github.com/mephistopheles4/stacks/issues/584)
**Issue:** [#584](https://github.com/mephistopheles4/stacks/issues/584), ticket 6 of the-pact's [#542](https://github.com/mephistopheles4/the-pact/issues/542)
**Spec:** [revision 3 on #542](https://github.com/mephistopheles4/the-pact/issues/542#issuecomment-6823747749)

## Decision

`docs/threat-model.md` is this repository's threat model. It opens with the
boundaries, seven of them: the public site, the deploy, outside lookups and
imports, the tracker and pull requests, updates and CI, the Ask the library
Worker, and the device-cloud checks. Each names what crosses, the controls that
hold it by source with when each does not hold, and its residual as an accepted
class. Then come the scope, the accepted classes, a residual-risk chart and the
open issues. It holds no history and no author.

`SECURITY.md` keeps how to report a vulnerability and points at it. Nothing counts
the file's words: keeping it short enough to be read is review's work
([ADR-0201](./0201-the-word-caps-are-removed.md)).

## Why

`SECURITY.md` held the threat content as a list of risks with no boundaries, no
named controls and no statement of what the machine is. Sessions ruling on
security had nothing to place a finding on, so they rebuilt controls the
harness, GitHub or the host already hold, and brought the owner paths that start
and end on the owner's own computer. The pact's review procedure has a guide
that places each finding on a boundary first, and this file is what it reads.

## What was placed where

- **In:** private notes reaching the public build (the public site, held by
  invariant 2 and G2); crafted import files and provider bytes (outside input);
  the Worker, with visitors' questions going to Workers AI (off the machine, held
  by the Worker storing no question and logging only outcome codes and counts, with
  the gateway's logging-off an open issue, and approved by ADR-0127).
- **The machine's:** the vault at rest, and a vault value that escapes its path.
  A hostile vault was already not defended.
- **Out as a class:** data loss in a vault. Its gates stay, and `AGENTS.md` says
  that loosening them is a spec change.

## What was refused

- **Moving provenance into the file or a new log.** The owner's words: "We already
  have ADRs and logs. I don't think we need to keep provenance at all." The history
  of each risk is in git and in the dated logs.
- **Naming a control nobody has read back.** The GitHub controls were read live.
  A host control that is declared in `infra/` and not read back is named under Open
  issues, and never under Controls.

## Consequences

- A host control moves from Open issues to Controls only once it is applied and read
  back; applying one is the owner's step.
- `SECURITY.md` has no table of platform settings. The GitHub ones that were
  readable are named under their boundary; Dependabot malware alerts and grouped
  security updates have no read and are not named.

## How this was decided

- **2026-11-29** — the 3,000-word cap and its check, G72, went (STACKS-19): a cap
  forced security text to be trimmed.
- **2026-12-28** — brought up to date (STACKS-67): the cap left the title and the file
  name, and the seventh boundary joined the list. The threat model itself is unchanged.
