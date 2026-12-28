# ADR-0224 — The older specs fold into the docs that say what holds now

**Date:** 2026-12-11
**Status:** accepted.
**Issue:** STACKS-30

## Decision

The spec files in `docs/spec/`, and the rows for specs that are comments, go. What a spec says that is true today and written nowhere else moves first: to [`commands.md`](../commands.md), [`gates.md`](../gates.md), a comment beside the code, or a record here when it is a reason.

Five parts of the product had no document that says how they work now: the metadata merge, the picked-up book, the room, Ask the library, and the site's notices, attribution and analytics. Each gets one under `docs/spec/<part>/`. Its claims are numbered `C1`, `C2` and on, and each names the test that holds it, or says that none does.

A link from a record or a log to a removed spec becomes a permalink to the last commit that held the file. Only the target of the link changes. The words stay. A link to a deleted record from a log or a dated research note is treated the same way, at a commit that has it; every other link to one goes to its new home ([the steps](README.md#when-a-decision-changes)).

## Why

A spec describes one change. Later specs and records amended earlier ones without rewriting them, so a reader had to work out which parts still held, and the index called some finished work unbuilt.

The files were kept at first, because moving them meant rewiring every place that names one. That cost is paid here once, and each citation now leads to the text that holds today.

## What it costs

A reader who wants the whole argument behind an old change opens it in Git history. Deleting a comment spec's row also ends that comment's standing as a spec: it is history from then on.

Nothing checks that a claim is still true when its test changes.

## How this was decided

The owner, relayed by the session leading the work, answered *"go"* to folding the specs in as the owner's `grimoire` repository did. The leading session picked the five parts and the permalinks.

**2026-12-28**: the notes on which paragraphs this replaced in other records are cut, and the link rule covers a deleted record too (STACKS-67).
