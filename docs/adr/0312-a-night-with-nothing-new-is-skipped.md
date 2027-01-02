# ADR-0312 — A night with nothing new to measure is skipped

**Date:** 2027-01-02
**Status:** accepted
**Issue:** STACKS-91

## Decision

**A scheduled full run is skipped when `main` has not moved since the newest healthy
full record, until that record is 36 hours old.** The job `decide` in `metrics.yml`
asks `planNight` in `scripts/lib/night-plan.ts`:

| The slot | What happens |
| --- | --- |
| Asked for by hand | Always runs |
| No healthy full record, or none that can be read | Runs |
| The newest healthy full record is 36 hours old or more | Runs |
| `main` has moved since it, in the night slot | Runs |
| Anything else | Skipped |

- **Healthy and full** means `run_ok 1` with a mutation score. A failed night and a
  merge record don't count.
- **There is a second slot, at 15:17 UTC, that only catches up.** It runs when the
  record has reached 36 hours, which is usually after a night that failed.
- **A skipped slot writes no record**, and never a copy of the last score. Its job
  summary says why it was skipped.
- **Any doubt runs the night.** When `decide` fails, `nightly` runs.
- **Only a run on `main` writes a record.** A full run dispatched on a branch keeps
  its report as an artifact. A record of a branch would also make this rule take
  `main` for measured.

## Why

A full run took 2 to 5 hours at the end of 2026. Of 146 full runs, 68 measured the same
commit as the run before. The calibration window counts distinct trees, so those
nights added no sample to it.

**Why not skip until `main` moves.** Two limits end at 3 days: `STALE_AFTER_DAYS`
refuses a deploy, and `MAX_GAP_DAYS` ends a calibration streak. An unchanged `main`
still needs a record inside both.

**Why 36 hours and a second slot.** The slots are 12 hours apart. In the worst case one
is skipped just before 36 hours, the next starts 12 hours later and fails, and the retry
starts at 60. That leaves 12 hours for the run, and for GitHub starting it late. With
one slot a day, the retry would start at up to 84.

**What it doesn't promise.** GitHub starts these slots 7 hours late on a typical day,
and once 23 hours late. What matters is how much later the retry is than the slot that
was skipped: up to 6 hours fits. In a simulation over the last 100 start times, a
failed night passed the 3 days in about 1 case in 100. Then a deploy is refused and the
calibration streak ends, until the next healthy run.

**What it would have saved.** The rule was replayed over the 146 full runs on the
record, with the night slot alone. It skips 43 of them, and 3,967 of 13,844 minutes of
mutation testing (29%). The second slot takes a little of that back, after a failed
night.

## What was turned down

- **Copying the last score into a record for the skipped night.** It would be a
  measurement nobody made.
- **Widening the two 3-day limits.** They tell a dead nightly from a quiet one.

## What it costs

- **Fewer repeat runs of one commit.** They are how the tool's own noise is seen, and
  an unchanged `main` now gives one about every second day.
- **Fewer survivor records.** `scripts/persistent-survivors.ts` counts records, so the
  same number reaches further back.
- **A failed night is noticed the same way as before**, by a red run. The second slot
  doesn't retry it on the same day unless the record has reached 36 hours.

## How this was decided

The owner agreed to skipping on 2027-01-02, and asked whether it breaks the ratchet
or the dashboard. It breaks neither: the window counts distinct trees, and the charts
draw across a gap of up to 3 days. The session working on STACKS-91 chose the 36 hours
and the second slot.
