# ADR-0212 — `docs/progress.md` is retired, and the tracker says what is open

**Date:** 2026-12-06
**Status:** accepted.
**Issue:** STACKS-2
**Supersedes:** parts of [ADR-0040](0040-the-log-is-one-file-per-episode.md) and [ADR-0150](0150-the-agent-docs-hold-what-holds-now.md), named below. No record's wording is edited; only link targets were pinned.

## Decision

`docs/progress.md` is deleted. What is open, in flight or waiting on the owner is on Linear, team `STACKS`, and no file in the repository restates it.

- **Current state** went to the tracker. Every GitHub issue its rows cited was closed; the owner steps still open went to one Linear issue, STACKS-29.
- **Environment findings**, *The deploy check and the zone* and the still-true notes to the next session moved unedited to the end of [`docs/commands.md`](../commands.md#environment-findings).
- **The log index** is gone. `docs/log/` file names are dated and sort themselves; a new investigation still gets its own file there.
- **No change records itself in a status file any more.** AGENTS.md's same-commit rule for `progress.md` is dropped; the rule for `docs/gates.md` stays.
- ADR-0040: the spine is retired; one file per episode in `docs/log/`, and G29 keeping the links honest, stand. ADR-0150: the agent docs still hold what holds now; one of them is gone.

Records that linked the file (ADRs, `docs/log/`, the locked specs) now link it at the last commit that had it, so what they say is unchanged and G29 stays green.

## Why

The owner, on STACKS-2 (moved from GitHub #638): *"Do we need to hold on to progress.md anymore? I think we should simply nuke it."* Confirmed on 2026-12-06: the backlog and the tracker replace the progress file. Most of the file repeated the open issues, `git log` and the `docs/log/` folder, and every change had to append to it to record itself, which is how it went stale: on the day it was retired, every row it called "in review" had closed.

## What it costs

A cold session has no single file that says where things are; it reads the tracker instead, which needs the Linear connector or the web. A repository clone alone no longer says what is open.
