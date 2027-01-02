/**
 * How long a full mutation run usually takes, and when that is too long.
 *
 * ⚠️ **It warns and never refuses.** A slow run has no single diff that fixes it,
 * which makes it a trend
 * ([ADR-0054](../../docs/adr/0054-a-check-is-a-gate-or-a-trend.md)).
 */
import { DAY, trendValueOf, type ParsedRecord } from './metrics-read.ts';

/** The days a typical run is taken over, and the fewest runs that can say what is typical. */
export const TYPICAL_DAYS = 7;
export const TYPICAL_RUNS = 3;

/**
 * 200 minutes. `metrics.yml` stops a run after 330, and one commit has taken 1.65
 * times as long on one machine as on another, so a typical run past 200 minutes can
 * be cut off on a slow machine, and the `finish` job then has to carry it on.
 *
 * The trend page's panel repeats all three numbers, and the test holds it to them.
 */
export const LONG_RUN_MINUTES = 200;

/**
 * The median of the last week's full runs, in minutes, or `undefined` when there
 * are too few. The median, because one slow machine must not raise it.
 */
export function typicalRunMinutes(
  records: readonly ParsedRecord[],
  now: number,
): number | undefined {
  const minutes = records
    .filter(({ timestamp }) => timestamp !== undefined && now - timestamp <= TYPICAL_DAYS * DAY)
    .map((record) => trendValueOf(record, 'mutation-run-runtime'))
    .filter((seconds) => seconds !== undefined)
    .map((seconds) => seconds / 60)
    .sort((one, other) => one - other);
  if (minutes.length < TYPICAL_RUNS) return undefined;

  const middle = minutes.length / 2;
  const low = minutes[Math.ceil(middle) - 1] ?? 0;
  const high = minutes[Math.floor(middle)] ?? 0;
  return (low + high) / 2;
}

/** The line a deploy prints. */
export function renderRunLength(records: readonly ParsedRecord[], now: number): string {
  const typical = typicalRunMinutes(records, now);
  const limit = `${String(LONG_RUN_MINUTES)} minutes`;
  if (typical === undefined) {
    return `full mutation run — fewer than ${String(TYPICAL_RUNS)} in the last ${String(TYPICAL_DAYS)} days, so no typical length to compare with ${limit}`;
  }
  const length = `full mutation run — typically ${String(Math.round(typical))} minutes over the last ${String(TYPICAL_DAYS)} days`;
  return typical > LONG_RUN_MINUTES
    ? `! ${length}, past the limit of ${limit}: on a slow machine it can be cut off, and the finish job has to carry it on. This warns and refuses nothing; see docs/commands.md, "When a full run takes too long".`
    : `${length}; the limit is ${limit}`;
}
