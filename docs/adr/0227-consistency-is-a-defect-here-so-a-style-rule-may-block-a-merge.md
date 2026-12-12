# ADR-0227 — Consistency is a defect here, so a style rule may block a merge

**Date:** 2026-12-11, recording a decision made on 2026-08-23
**Status:** accepted.
**Issue:** [#229](https://github.com/mephistopheles4/stacks/issues/229)

## Decision

A check may join `gates` when two things are true. The person who hits the red can clear it with a named command, and the red reports something wrong in the change. Style rules pass the first test easily: `pnpm format` and `pnpm lint:md:fix` are the fix.

The second test is the choice made here: **inconsistent form counts as something wrong**. Several gates read source files as text, so a changed quote style can break one, with a message that does not say so. Inconsistency that breaks no gate counts too.

## What was rejected

- **Counting it only where a gate reads the text.** It is stricter, and it would drop MD049 (`*` for emphasis), which rests on the wider reading alone. If the Markdown rules prove noisy, MD049 goes first.
- **Keeping style checks off pull requests.** This was the first answer on the issue, and it lost to the measurement that the gates already punish a style change, confusingly.

## What it costs

With this reading every style rule passes the second test, so only the first one still sorts them. A rule with no working fix command does not get in.

## How this was decided

On #229, and followed by the `style` job since it landed. `.markdownlint.jsonc` said that no record existed. This is that record, written when the old spec that carried the reasoning was removed.
