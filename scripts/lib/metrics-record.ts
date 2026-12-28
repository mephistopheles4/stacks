/**
 * Where the record lives, and which of it a sync has not seen.
 *
 * **Exactly one piece of code knows where the record lives**, which is this
 * one. `pnpm trend:sync` pulls the branch through here, and the deploy-side
 * staleness refusal reads it through here too — a second answer to *where is
 * the record* is the shape that lets two checks disagree about whether one
 * exists. See ADR-0060.
 *
 * The record is **durable, never immutable**: the `metrics` branch is
 * unprotected and force-pushable by construction, and append-only is a
 * convention enforced by nothing. The argument lives in
 * [ADR-0055](../../docs/adr/0055-ci-writes-a-durable-record.md).
 *
 * ⚠️ **The fetch is anonymous and writes a remote-tracking ref**, rather than
 * being read out of `FETCH_HEAD`. The repo is public, so no credential is
 * involved at this end. `commit-metrics.ts`'s shallow fetch is the other end: it
 * appends and pushes.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gitOutput, gitStatus } from './git.ts';
import { REPO_ROOT } from './repo-root.ts';
import { parseState } from './trend-state.ts';

/** The orphan branch CI commits one `.prom` file per run to. */
export const METRICS_BRANCH = 'metrics';

/** The directory inside that branch, and inside the local store, holding them. */
export const RECORD_DIR = 'metrics';

/** Where a fetched branch is kept locally. */
export const METRICS_REF = `refs/remotes/origin/${METRICS_BRANCH}`;

/** The orphan branch holding one night's surviving mutants per file, and its local ref. */
export const SURVIVORS_BRANCH = 'survivors';
export const SURVIVORS_REF = `refs/remotes/origin/${SURVIVORS_BRANCH}`;

/**
 * Where the deploy puts a tip it fetches itself: to read the commit the last sync
 * imported when this checkout lacks it, and to ask whether the branch has moved on.
 * A ref of its own, so a probe leaves `METRICS_REF` as the checkout had it.
 */
export const PROBE_REF = `refs/remotes/origin/${METRICS_BRANCH}-probe`;

export interface RecordName {
  name: string;
  /** Unix seconds, from the filename — the cheapest possible staleness read. */
  timestamp: number;
  /** The commit CI recorded, or `edge` for a locally-written probe row. */
  source: string;
}

/**
 * `<timestamp>-<sha>.prom`, or `undefined` for anything else.
 *
 * Undefined rather than a guess: a name this cannot date has no place in a
 * timestamp-ordered import, and inventing one would put its samples at the
 * wrong hour permanently — a replay is exactly what this record exists to make
 * possible.
 */
export function parseRecordName(name: string): RecordName | undefined {
  const match = /^(\d+)-([0-9a-z]+)\.prom$/.exec(name);
  if (match === null) return undefined;

  const timestamp = Number(match[1]);
  if (!Number.isFinite(timestamp)) return undefined;

  return { name, timestamp, source: match[2] ?? '' };
}

/**
 * Every name that is a record, oldest first; anything else is left out.
 *
 * Sorted because promtool appends as it parses: a document whose samples run
 * backwards is a rejected file, not a re-ordered one.
 */
export function recordsInOrder(names: readonly string[]): string[] {
  return names
    .map((name) => parseRecordName(name))
    .filter((record): record is RecordName => record !== undefined)
    .sort((one, other) => one.timestamp - other.timestamp || one.name.localeCompare(other.name))
    .map((record) => record.name);
}

export interface FetchedRecord {
  /** The branch tip this listing came from. */
  tip: string;
  /** Every `.prom` filename on it, unordered. */
  names: string[];
}

/**
 * Fetch the branch and list what is on it, or `undefined` when it cannot.
 *
 * `undefined` covers offline, no remote, and a branch nobody has written yet —
 * all three leave the caller with the same move, which is to carry on with
 * whatever is already in the store and say what happened.
 */
export function fetchRecords(
  cwd: string = REPO_ROOT,
  options: readonly string[] = [],
): FetchedRecord | undefined {
  return fetchInto(METRICS_REF, cwd, options);
}

/**
 * The branch tip as it stands **now**, in a ref of its own (`PROBE_REF`): the
 * deploy's one request, never the sync's.
 */
export function probeRecords(cwd: string = REPO_ROOT): FetchedRecord | undefined {
  return fetchInto(PROBE_REF, cwd);
}

/** Fetch `survivors` and answer its tip. Its files are read one at a time, when asked for. */
export function fetchSurvivors(cwd: string = REPO_ROOT): string | undefined {
  if (!fetchBranch(SURVIVORS_BRANCH, SURVIVORS_REF, cwd)) return undefined;
  return gitOutput(['rev-parse', SURVIVORS_REF], cwd);
}

function fetchInto(
  ref: string,
  cwd: string,
  options: readonly string[] = [],
): FetchedRecord | undefined {
  return fetchBranch(METRICS_BRANCH, ref, cwd, options) ? recordsAt(ref, cwd) : undefined;
}

function fetchBranch(
  branch: string,
  ref: string,
  cwd: string,
  options: readonly string[] = [],
): boolean {
  // `--refmap=` keeps the probe to its own ref. Without it git also moves the
  // remote-tracking branch a fetched ref would normally land on.
  const refspec = `+refs/heads/${branch}:${ref}`;
  return gitStatus(['fetch', '--no-tags', '--refmap=', ...options, 'origin', refspec], cwd) === 0;
}

/**
 * `.trend/` of the main checkout, asked of git in `cwd`: it sits beside the `.git`
 * every linked worktree shares, so a deploy from any of them reads one store.
 */
export function trendDir(cwd: string = REPO_ROOT): string | undefined {
  const common = gitOutput(['rev-parse', '--path-format=absolute', '--git-common-dir'], cwd);
  return common === undefined ? undefined : join(dirname(common), '.trend');
}

/** Where the sync writes what it imported, inside `.trend/`. */
export const STATE_FILE = 'state.json';

/** The `metrics` tip the last good sync imported, or `undefined` when none did. */
function importedTip(cwd: string): string | undefined {
  const dir = trendDir(cwd);
  if (dir === undefined) return undefined;
  const path = join(dir, STATE_FILE);
  return existsSync(path) ? parseState(readFileSync(path, 'utf8'))?.tip : undefined;
}

/**
 * What the store holds: the records at the tip the last good sync **imported**.
 *
 * ⚠️ **Never a remote-tracking ref.** A fetch moves those with nothing imported, so
 * the check would judge records the dashboard has never shown. `state.json` moves
 * only after a good import ([ADR-0060](../../docs/adr/0060-the-deploy-reads-the-mirror-and-the-probe-never-moves-it.md)).
 *
 * The sync fetches in a clone of its own, so this checkout may lack that commit;
 * then one anonymous fetch gets it. `undefined` when no sync has ever imported.
 */
export function storedRecords(cwd: string = REPO_ROOT): FetchedRecord | undefined {
  const tip = importedTip(cwd);
  if (tip === undefined) return undefined;
  if (!holdsCommit(tip, cwd)) probeRecords(cwd);
  return recordsAt(tip, cwd);
}

/** The `.prom` filenames at one ref or commit, with the tip they came from. */
function recordsAt(ref: string, cwd: string): FetchedRecord | undefined {
  const tip = gitOutput(['rev-parse', ref], cwd);
  if (tip === undefined || tip === '') return undefined;

  const listing = gitOutput(['ls-tree', '--name-only', tip, `${RECORD_DIR}/`], cwd);
  if (listing === undefined) return undefined;

  const names = listing
    .split('\n')
    .map((line) => line.trim().replace(new RegExp(`^${RECORD_DIR}/`), ''))
    .filter((name) => name !== '');

  return { tip, names };
}

/**
 * One record's bytes, straight out of the object store.
 *
 * `cat-file` rather than `show`, because this wants the blob as it was
 * committed and not as a checkout filter would render it — a `.prom` file with
 * a `\r` in it is a parse error over the whole document.
 */
export function readRecord(tip: string, name: string, cwd: string = REPO_ROOT): string | undefined {
  return gitOutput(['cat-file', 'blob', `${tip}:${RECORD_DIR}/${name}`], cwd);
}

/** Whether git has this commit here. */
export function holdsCommit(commit: string, cwd: string = REPO_ROOT): boolean {
  return gitOutput(['cat-file', '-e', `${commit}^{commit}`], cwd) !== undefined;
}

/** Whether `to` contains `from`. A commit git does not have is never contained. */
export function descends(from: string, to: string, cwd: string = REPO_ROOT): boolean {
  return gitStatus(['merge-base', '--is-ancestor', from, to], cwd) === 0;
}
