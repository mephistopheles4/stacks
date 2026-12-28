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
 * involved at this end — and a real ref is what keeps the objects of the tip a
 * previous sync imported from being pruned, which is what
 * `isFastForward` needs to be able to answer at all. `commit-metrics.ts`'s
 * shallow fetch is the other end and has no such need: it appends and pushes.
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

/**
 * Where the deploy's **disambiguating** fetch puts the tip it just asked for: a ref
 * of its own, so asking whether the branch has moved on leaves `METRICS_REF`, which
 * `pnpm trend:sync` writes, as it was.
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
 * The records to import, oldest first.
 *
 * **By name and not by watermark.** *"Newer than what is stored"* is not
 * something a timestamp alone can spell: two runs can share a second but
 * not a second *and* a commit, so a merge and a nightly landing together would
 * cost the second one permanently. The imported set is small — one entry per CI
 * run — and it makes the second run of a sync a no-op by construction rather
 * than by arithmetic.
 *
 * Sorted because promtool appends as it parses: a document whose samples run
 * backwards is a rejected file, not a re-ordered one.
 */
export function selectNewRecords(
  available: readonly string[],
  imported: readonly string[],
): string[] {
  const seen = new Set(imported);

  return available
    .map((name) => parseRecordName(name))
    .filter((record): record is RecordName => record !== undefined)
    .filter((record) => !seen.has(record.name))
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
export function fetchRecords(cwd: string = REPO_ROOT): FetchedRecord | undefined {
  return fetchInto(METRICS_REF, cwd);
}

/**
 * The branch tip as it stands **now**, in a ref of its own (`PROBE_REF`).
 *
 * The deploy's one request when the staleness refusal fires. Same fetch, same
 * anonymity, different ref.
 */
export function probeRecords(cwd: string = REPO_ROOT): FetchedRecord | undefined {
  return fetchInto(PROBE_REF, cwd);
}

function fetchInto(ref: string, cwd: string): FetchedRecord | undefined {
  // `--refmap=` keeps the probe to its own ref. Without it git also moves the
  // remote-tracking branch a fetched ref would normally land on.
  const fetched = gitStatus(
    ['fetch', '--no-tags', '--refmap=', 'origin', `+refs/heads/${METRICS_BRANCH}:${ref}`],
    cwd,
  );
  if (fetched !== 0) return undefined;

  return recordsAt(ref, cwd);
}

/** Where the sync writes what it imported, inside `.trend/`. */
export const STATE_FILE = 'state.json';

/**
 * The `metrics` tip the last sync imported, or `undefined` when none did.
 *
 * Read from the main checkout's `.trend/`, beside the `.git` every linked worktree
 * shares, so a deploy from any of them judges one store.
 */
function importedTip(cwd: string): string | undefined {
  const common = gitOutput(['rev-parse', '--path-format=absolute', '--git-common-dir'], cwd);
  if (common === undefined) return undefined;
  const path = join(dirname(common), '.trend', STATE_FILE);
  const tip = existsSync(path) ? parseState(readFileSync(path, 'utf8'))?.tip : undefined;
  return tip !== undefined && /^[0-9a-f]{40}$/.test(tip) ? tip : undefined;
}

/**
 * What the last sync **imported**, asking the network nothing.
 *
 * **This is what "deploy reads the local store" means.** The sync writes the tip only
 * after its import succeeded, so this names what the trend page holds. *"You have not
 * synced"* and *"CI stopped writing"* wear one face here, and one probe is then needed
 * to tell them apart
 * ([ADR-0060](../../docs/adr/0060-the-deploy-reads-the-mirror-and-the-probe-never-moves-it.md)).
 *
 * `undefined` when no sync has imported anything: the dated bootstrap has an answer
 * for that and a staleness bound does not.
 */
export function storedRecords(cwd: string = REPO_ROOT): FetchedRecord | undefined {
  const tip = importedTip(cwd);
  return tip === undefined ? undefined : recordsAt(tip, cwd);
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

/**
 * Whether the branch has only grown since the tip a sync last imported.
 *
 * ⚠️ **Tamper-evident, and deliberately not tamper-proof.** Nothing can stop a
 * force-push to an unprotected branch; what this buys is that the next sync
 * *notices*, rather than importing across a rewrite and leaving a store nobody
 * can reconcile with the branch. Adopted in ADR-0059,
 * because once a floor is armed the branch's history **is** its
 * calibration evidence, and a rewrite that goes unnoticed is worse than an
 * unarmed floor — it is indistinguishable from a good one.
 *
 * `true` when the stored tip is unknown to git at all, which is the honest
 * answer for a store whose objects were pruned: this cannot see a rewrite there
 * and must not claim to.
 */
export function isFastForward(from: string, to: string, cwd: string = REPO_ROOT): boolean {
  if (from === to) return true;
  if (gitOutput(['cat-file', '-e', `${from}^{commit}`], cwd) === undefined) return true;

  return gitStatus(['merge-base', '--is-ancestor', from, to], cwd) === 0;
}
