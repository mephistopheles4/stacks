# ADR-0306 — A cut-off nightly mutation run is finished by a second job

**Date:** 2027-01-01
**Status:** accepted
**Issue:** STACKS-88

## Decision

**The nightly stops its own mutation run after 5 h 30, and a second job carries it
on.** The job `finish` in `metrics.yml` runs after `nightly`, never beside it, and
only when that run was stopped. It tests the mutants that are left, on the same
commit, and writes the night's one record. Every other night skips it.

- **A reporter writes each result down as it arrives.** `stryker.journal.mjs` adds
  one line to `artifacts/stryker/current/journal.jsonl` for each mutant. The first
  line lists the tests.
- **The journal becomes an incremental file.** `scripts/mutation-scopes.ts
  --resume-from <journal> --resume-write <report>` builds it, and Stryker reads it
  through `--incrementalFile`. A broken line is dropped, so its mutant is tested
  again. A journal that can't be used leaves no file, and every mutant is tested.
- **A cut-off `nightly` uploads the journal, records nothing and stays green.** The
  night's row is `finish`'s to write.
- **Only the time limit counts as a cut.** A run killed for another reason, such as
  memory, is a failed night as before.
- **There is no third job.** When `finish` is stopped too, it writes the record of a
  failed night, `run_ok 0`, and is red
  ([ADR-0055](./0055-ci-writes-a-durable-record.md)).

This is the one exception to the rule that a score is never built from reused
results ([`docs/gates.md`](../gates.md), *Not gated, deliberately*). Reuse goes
wrong when something changed between the two runs. Here the commit, the lockfile
and the night are the same.

## Why

GitHub stops a job after 6 hours, and Stryker writes its report only after the last
mutant. On 1 January 2027 a slow machine lost 28,754 finished results of 30,613.
The same commit can take 1.65 times as long from one night to the next, so a run
that normally takes about 3 h 20 has less room than it looks.

**Shown on a small scale**, in a container, with 300 mutants over 4 files. A run
stopped by `timeout` and carried on gave each mutant the same status as an uncut
run, and the same survivor record below its header. So did a journal broken off in
the middle of a line, and a second run that was killed and carried on. A separate
run on `ray-bvh.ts` reused all 13 results unchanged, 6 of them real 120-second
timeouts.

## What was turned down

- **Testing only what changed since the last night.** It hides survivors that a
  full run finds ([the measurement](../log/2026-09-22-incremental-is-not-score-neutral.md)).
- **Splitting the run over parallel jobs.** The owner turned that down.
- **Naming the reporter in `stryker.config.mjs`.** `plugins` is part of
  `configHash`, so every calibration window would start again for a change that
  moves no score. The flag is on the command line instead.

## What it costs

- **`--reporters` repeats the config's list**, because the flag replaces it. G44
  (`stryker-reporters`) holds the two together.
- **About 18 MB written during a full night**, estimated from one night's report.
- **`mutation-run-runtime` on such a night is the sum of both jobs**, each with its
  own first run of the tests. It reads longer than one uncut run would.
- **The two jobs can land on different machines.** A mutant near the 120-second
  limit can then get either result, as it can between any two nights.

## How this was decided

The session working on STACKS-88 proposed it, and its lead chose it on 2027-01-01,
on condition that the small run above passed first. The owner had not ruled on the
second job when this was written.
