/**
 * Step 0b of `scripts/deploy.ts`, apart from the script: G39's reading ritual
 * and what a stale trend record refuses.
 *
 * It reads the store and the branch through git in `cwd` and judges them,
 * and answers the lines to print and what the run does next; the script prints
 * and exits. G39 (`metrics-freshness`) calls it directly over scratch
 * repositories, and starts the whole script only to see it wired in
 * (STACKS-34, after grimoire's GRIM-493). Why it refuses, and on what, is
 * documented where the script calls it.
 */
import { gitOutput } from './git.ts';
import {
  GATED_SERIES,
  SPINE_LANDED,
  STALE_AFTER_DAYS,
  judgeRecord,
  parseRecord,
  runInfoOf,
  scoresOf,
  type ParsedRecord,
} from './metrics-read.ts';
import {
  parseRecordName,
  probeRecords,
  readRecord,
  storedRecords,
  type FetchedRecord,
} from './metrics-record.ts';
import { scoreRun, type Tally } from './mutation-score.ts';
import { numbersFrom } from './pr-window.ts';
import type { MutationRun } from './ratchet-inputs.ts';
import {
  asDate,
  renderPanel,
  renderRefusal,
  scoredRecords,
  type Disambiguation,
  type PrWindow,
} from './trend-report.ts';

/**
 * How far back into the store one deploy reads.
 *
 * The healthy case stops on the first record: a nightly emits every series, so
 * the loop below breaks as soon as it has them and a second one carrying
 * scores for the delta. The cap only binds when a series is **missing**, where
 * every further record read buys nothing but a better sentence — once the scan
 * is past the bound, a series not yet seen is stale whatever its true age.
 */
const RECORD_LOOKBACK = 30;

/**
 * The store's newest records, parsed, newest first.
 *
 * ⚠️ **Parsed, not named.** The filename orders the candidates and answers
 * nothing: staleness here is per-series, and `1755600000-a1b2c3d.prom` cannot
 * say which series that run emitted. #121 designed this check to read a
 * filename, which was cheap and exactly right for the aggregate bound it was
 * written against; #140 made the bound per-series and that design could not
 * follow. See `scripts/lib/metrics-read.ts`.
 */
function trendRecords(store: FetchedRecord, cwd: string): ParsedRecord[] {
  const ordered = store.names
    .map((name) => parseRecordName(name))
    .filter((record) => record !== undefined)
    .sort((one, other) => other.timestamp - one.timestamp || other.name.localeCompare(one.name));

  const parsed: ParsedRecord[] = [];
  const seen = new Set<string>();
  let scored = 0;

  for (const record of ordered.slice(0, RECORD_LOOKBACK)) {
    const bytes = readRecord(store.tip, record.name, cwd);
    if (bytes === undefined) continue;

    const document = parseRecord(bytes);
    parsed.push(document);
    for (const [series, stamp] of document.trends) if (stamp !== undefined) seen.add(series);
    if (scoresOf(document).size > 0) scored += 1;

    // Two records carrying scores, because panel 1 is a delta and a delta needs
    // the run before this one. A merge record carries no score — the runtime
    // and the four counts, never `mutation-score` — so "the previous record"
    // and "the previous run that scored" are not the same thing.
    if (seen.size >= GATED_SERIES.length && scored >= 2) break;
  }
  return parsed;
}

/**
 * The pull requests merged between the two runs the panel compares.
 *
 * ⚠️ **`undefined` and `[]` are different answers, and the distinction is the
 * whole of panel 1.** An empty window beside a non-zero delta is a direct
 * measurement of the tool disagreeing with itself at a fixed commit — the
 * nightly runs whether or not `main` moved — while *the commits this record
 * names are not in this checkout* is nobody having measured anything.
 */
function prWindow(records: readonly ParsedRecord[], cwd: string): PrWindow {
  // The same two runs the panel compares, for the reason `scoredRecords` gives:
  // a window measured between a different pair attributes a movement to pull
  // requests that had nothing to do with it.
  const [latest, previous] = scoredRecords(records);
  const to = latest === undefined ? undefined : runInfoOf(latest)?.['commit'];
  const from = previous === undefined ? undefined : runInfoOf(previous)?.['commit'];
  if (to === undefined || from === undefined || to === 'unknown' || from === 'unknown')
    return undefined;

  const subjects = gitOutput(['log', '--format=%s', `${from}..${to}`], cwd);
  if (subjects === undefined) return undefined;

  // ⚠️ **Through `numbersFrom`, and no longer through a regex of its own.** The
  // record now carries a `pr_window` label — the page cannot run git, so a label
  // is its only route to this fact — and two spellings of *what is a merged pull
  // request* would let the print and the page disagree about one commit range.
  // The shared one is also stricter: it anchors the suffix, so `(#99)` mentioned
  // mid-subject is a reference rather than a merge.
  return numbersFrom(subjects.split('\n'));
}

/** Each scope's per-mutant resolution, from the last run **on this machine**. */
function scopeResolution(run: MutationRun): { resolution?: Map<string, Tally>; note?: string } {
  if (run.kind === 'none') {
    return {
      note: 'no per-mutant resolution — `pnpm mutation:run` writes one, and the record carries only the score',
    };
  }
  if (run.kind === 'unreadable') {
    return {
      note: `per-mutant resolution unreadable — ${run.why}\n    The report is there and cannot be parsed; \`pnpm mutation:run\` writes a fresh one.`,
    };
  }

  return {
    resolution: scoreRun(run.report, run.scopes).perScope,
    // Named rather than assumed: the record's score comes from a runner and the
    // resolution beside it comes from whenever this machine last ran Stryker.
    note: "resolution is this machine's last mutation run, which is not the run above",
  };
}

/**
 * One anonymous fetch of the branch tip, spent only when the refusal fires.
 *
 * A stale local store has two unrelated causes wearing one face — **you have
 * not synced**, and **CI stopped writing** — with opposite fixes. One request
 * tells them apart. Counting files is the right unit here and a filename is a
 * perfectly good answer to *"is there anything I have not imported"*; it is
 * *which series is stale* that a name cannot answer.
 */
function disambiguate(store: FetchedRecord | undefined, cwd: string): Disambiguation {
  const branch = probeRecords(cwd);
  if (branch === undefined) return { kind: 'unreachable' };

  const held = new Set(store?.names ?? []);
  const newer = branch.names.filter((name) => !held.has(name));
  if (newer.length > 0) return { kind: 'newer', newer: newer.length };

  const newest = branch.names
    .map((name) => parseRecordName(name))
    .filter((record) => record !== undefined)
    .sort((one, other) => other.timestamp - one.timestamp)[0];
  return {
    kind: 'same',
    branchNewest: newest === undefined ? undefined : asDate(newest.timestamp),
  };
}

export interface TrendGateInput {
  /** The checkout whose store and branch are read. */
  readonly cwd: string;
  /** Seconds since the epoch. */
  readonly now: number;
  /** This machine's last mutation run, for the panel's resolution column. */
  readonly run: MutationRun;
  readonly checkOnly: boolean;
  readonly stopAfterRecord: boolean;
}

export type TrendGateOutcome =
  /** `--stop-after-record`: end the run here, published nothing, exit 0. */
  | { readonly kind: 'stop' }
  | { readonly kind: 'go' }
  /** `--check-only`: say it, and go on. */
  | { readonly kind: 'warn'; readonly message: string }
  | { readonly kind: 'refuse'; readonly message: string };

/** Print the panel; refuse on the instrument. The score never refuses. */
export function trendGate(input: TrendGateInput): {
  lines: string[];
  outcome: TrendGateOutcome;
} {
  const { cwd, now } = input;
  const store = storedRecords(cwd);
  const records = store === undefined ? [] : trendRecords(store, cwd);
  const verdict = judgeRecord({ now, records });
  const lines: string[] = [];

  if (records.length === 0) {
    // The dated bootstrap's whole visible half. Printed rather than silent: a
    // deploy that said nothing during the exemption would make the first sign
    // of this machinery a refusal three days later.
    lines.push(`\ntrend record — no record yet (spine landed ${SPINE_LANDED})`);
  } else {
    const { resolution, note } = scopeResolution(input.run);
    lines.push(
      ...renderPanel({
        now,
        records,
        held: store?.names.length ?? 0,
        window: prWindow(records, cwd),
        resolution,
        resolutionNote: note,
      }),
    );
  }

  // ⚠️ **Here, between the print and the verdict, and not a line later.** Past
  // this point a record this machine happens to hold decides whether the run
  // goes on, which is exactly what the stop exists to take out of the question.
  //
  // Reached by `--stop-after-record` on every mode: past the branch guard
  // normally, and with the guard skipped under `--dry-run` or `--check-only`.
  if (input.stopAfterRecord) {
    lines.push(
      '\n--stop-after-record: stopping after the trend record, before it is judged.\n' +
        '  Nothing was built and nothing was published.',
    );
    return { lines, outcome: { kind: 'stop' } };
  }

  if (verdict.kind === 'fresh') return { lines, outcome: { kind: 'go' } };

  if (verdict.kind === 'bootstrap') {
    lines.push(
      `  day ${String(verdict.days)} of the dated bootstrap; this refuses from day ${String(STALE_AFTER_DAYS)}.\n` +
        '  `pnpm trend:sync` imports whatever the nightly has written since.',
    );
    return { lines, outcome: { kind: 'go' } };
  }

  const message = renderRefusal(verdict, now, disambiguate(store, cwd), records.length);
  return { lines, outcome: { kind: input.checkOnly ? 'warn' : 'refuse', message } };
}
