/**
 * A function hidden from both counters by one comment — the fixture for #244.
 *
 * ⚠️ **Not part of the inventory, and it must never become part of it.** Each
 * counter must *refuse* this file rather than count it, so no declared number
 * describes it and `INVENTORY` does not name it.
 *
 * The directive names both counting rules, so one file serves both counters.
 * Oxlint leaves a suppressed finding out of its report and says nothing, so each
 * counter also reads a copy of this file with the directive broken, and refuses
 * the finding only the copy has. See `findingsOf` in
 * `scripts/lib/oxlint-report.ts` (#244).
 *
 * ⚠️ **Both counters' tests assert the line `hidden` sits on, and read it from
 * this file rather than pinning a number.** Stryker's sandbox inserts
 * `// @ts-nocheck` into its copy and moves the function, so a literal passed
 * `pnpm test` and failed the 2026-09-22 nightly's dry run.
 */

// eslint-disable-next-line complexity, sonarjs/cognitive-complexity
export function hidden(a: boolean, b: boolean): number {
  if (a) return 1;
  if (b) return 2;
  return 3;
}
