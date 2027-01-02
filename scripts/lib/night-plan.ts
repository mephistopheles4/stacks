/**
 * Whether a scheduled night runs, or is skipped because `main` stands still.
 *
 * A full run on a commit already measured adds no sample to a calibration window,
 * which counts distinct trees. But both limits that read the record end at 3 days,
 * `STALE_AFTER_DAYS` for a deploy and `MAX_GAP_DAYS` for a window, so an unchanged
 * `main` is still measured about every second day. The arithmetic is in
 * [ADR-0312](../../docs/adr/0312-a-night-with-nothing-new-is-skipped.md).
 */
import { parseRecord, runHealthOf, runInfoOf, scoresOf } from './metrics-read.ts';
import { selectNewRecords } from './metrics-record.ts';

/**
 * Hours after a healthy full record at which the next slot measures again, whatever
 * `main` did.
 *
 * ⚠️ **Raising it takes room from a failed night.** The slots are 12 hours apart, so
 * in the worst case one is skipped just under this age, the next fails 12 hours
 * later, and the retry starts 12 hours after that. 36 leaves 12 hours before the
 * 3-day limits, for a run of up to 6 and a retry that GitHub starts 6 hours late.
 */
export const MEASURE_AGAIN_HOURS = 36;

/** The newest full run that computed everything it declared. */
export interface FullRun {
  /** Unix seconds, when its record was written. */
  readonly at: number;
  readonly commit?: string;
}

export interface NightInput {
  /** The workflow's event: only `schedule` is ever skipped. */
  readonly event: string;
  /** Whether this is the day's second slot, which only catches up. */
  readonly catchUp: boolean;
  /** Unix seconds. */
  readonly now: number;
  /** The commit this run would measure. */
  readonly head: string;
  /** `undefined` when there is none, or the record could not be read. */
  readonly last: FullRun | undefined;
}

export interface NightPlan {
  readonly run: boolean;
  /** One sentence, for the log and the job summary. */
  readonly why: string;
}

/**
 * The newest healthy run that scored, from the record's file names in any order.
 * `read` is asked for one file at a time, newest first, until one answers.
 */
export function lastFullRun(
  names: readonly string[],
  read: (name: string) => string | undefined,
): FullRun | undefined {
  for (const name of selectNewRecords(names, []).toReversed()) {
    const record = parseRecord(read(name) ?? '');
    if (record.timestamp === undefined || runHealthOf(record) !== true) continue;
    if (scoresOf(record).size === 0) continue;
    return { at: record.timestamp, commit: runInfoOf(record)?.['commit'] };
  }
  return undefined;
}

/** Any doubt runs the night: a run too many costs hours, and a missing one the record. */
export function planNight({ event, catchUp, now, head, last }: NightInput): NightPlan {
  if (event !== 'schedule') return { run: true, why: 'This run was asked for by hand.' };
  if (last === undefined) return { run: true, why: 'No healthy full record could be read.' };

  const seconds = now - last.at;
  // Whole hours, rounded down, so that an age never reads as the limit it is under.
  const age = `${String(Math.floor(seconds / 3600))} hours`;
  if (seconds < 0) return { run: true, why: 'The newest full record is dated in the future.' };
  if (seconds >= MEASURE_AGAIN_HOURS * 3600) {
    return { run: true, why: `The newest healthy full record is ${age} old.` };
  }
  if (last.commit !== head) {
    return catchUp
      ? {
          run: false,
          why: `The newest healthy full record is only ${age} old, and the next night measures what has merged since.`,
        }
      : { run: true, why: 'main has moved since the newest healthy full record.' };
  }
  return {
    run: false,
    why: `main has not moved since the newest healthy full record, which is ${age} old. It is measured again once that record is ${String(MEASURE_AGAIN_HOURS)} hours old.`,
  };
}
