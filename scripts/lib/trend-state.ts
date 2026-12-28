/**
 * What one round of the dashboard's sync decides, apart from the round itself.
 *
 * `scripts/trend-sync.ts` fetches, imports and moves files; every decision it
 * takes on the way is here, pure, so `./trend-state.test.ts` reaches it: whether
 * a history was rewritten, what `.trend/state.json` says afterwards, and which
 * blocks go.
 */
import type { ScopeCounts } from './survivor-record.ts';

/** Why the last round imported no data, as the page names it. */
export const SYNC_PROBLEMS = ['failed', 'metrics-rewritten', 'survivors-rewritten'] as const;

export type SyncProblem = (typeof SYNC_PROBLEMS)[number];

/** `.trend/state.json`. Only a good round moves the first four. */
export interface StoreState {
  /** The `metrics` tip the last good round imported: what the deploy check judges. */
  tip?: string;
  /** The `survivors` tip of that round. */
  survivorsTip?: string;
  /** The data blocks that round put in the store. */
  blocks: string[];
  /** When that round was, in unix seconds. */
  syncedAt?: number;
  /** When any round last got as far as judging the branches. */
  attemptedAt?: number;
  problem?: SyncProblem;
}

const COMMIT = /^[0-9a-f]{40}$/;

/** A block's folder name, a ULID. The store's other entries are `wal`, `lock` and the like. */
const BLOCK_NAME = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export function isBlockName(name: string): boolean {
  return BLOCK_NAME.test(name);
}

function isCommit(value: unknown): value is string {
  return typeof value === 'string' && COMMIT.test(value);
}

function isBlockList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((one) => typeof one === 'string' && isBlockName(one));
}

function isProblem(value: unknown): value is SyncProblem {
  return SYNC_PROBLEMS.includes(value as SyncProblem);
}

/**
 * The state a file holds, or `undefined` when any field is not what it claims.
 *
 * ⚠️ **A field that is wrong is never dropped.** Dropping a damaged `tip` would
 * read as a first sync, and a rewritten history would be imported unnoticed. The
 * tips also reach git as arguments and the blocks reach the disk as paths.
 *
 * A file from before the sync ran by itself has a `tip` and other fields; the tip
 * counts and the rest is ignored.
 */
export function parseState(text: string): StoreState | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;

  const { tip, survivorsTip, blocks, syncedAt, attemptedAt, problem } = parsed as Record<
    string,
    unknown
  >;
  const state: StoreState = { blocks: [] };
  if (tip !== undefined) {
    if (!isCommit(tip)) return undefined;
    state.tip = tip;
  }
  if (survivorsTip !== undefined) {
    if (!isCommit(survivorsTip)) return undefined;
    state.survivorsTip = survivorsTip;
  }
  if (blocks !== undefined) {
    if (!isBlockList(blocks)) return undefined;
    state.blocks = blocks;
  }
  if (syncedAt !== undefined) {
    if (typeof syncedAt !== 'number') return undefined;
    state.syncedAt = syncedAt;
  }
  if (attemptedAt !== undefined) {
    if (typeof attemptedAt !== 'number') return undefined;
    state.attemptedAt = attemptedAt;
  }
  if (problem !== undefined) {
    if (!isProblem(problem)) return undefined;
    state.problem = problem;
  }
  return state;
}

export function serializeState(state: StoreState): string {
  return `${JSON.stringify(state, null, 2)}\n`;
}

/** The state with both tips forgotten: `--rebuild`, the owner accepting the history as it stands. */
export function withoutTips(state: StoreState): StoreState {
  const rest = { ...state };
  delete rest.tip;
  delete rest.survivorsTip;
  return rest;
}

/** What a round asks git about a commit. */
export interface History {
  /** Whether the clone has this commit at all. */
  holds: (commit: string) => boolean;
  descends: (from: string, to: string) => boolean;
}

/**
 * Which branch's history was replaced since the last good round, if any.
 *
 * ⚠️ **An old tip the clone does not have counts as rewritten.** The clone fetches
 * whole branches, so a tip it once imported can only be missing because the branch
 * no longer leads to it. Asked before `descends`, which cannot tell the two apart.
 */
export function rewrittenBranch(
  state: StoreState,
  tips: { metrics: string; survivors: string },
  history: History,
): SyncProblem | undefined {
  const replaced = (from: string | undefined, to: string): boolean =>
    from !== undefined && from !== to && !(history.holds(from) && history.descends(from, to));

  if (replaced(state.tip, tips.metrics)) return 'metrics-rewritten';
  if (replaced(state.survivorsTip, tips.survivors)) return 'survivors-rewritten';
  return undefined;
}

export type RoundResult =
  | { kind: 'good'; tip: string; survivorsTip: string; blocks: string[] }
  | { kind: 'bad'; problem: SyncProblem };

/** The state after a round that ended at `at`, in unix seconds. */
export function stateAfter(before: StoreState, at: number, result: RoundResult): StoreState {
  if (result.kind === 'bad') return { ...before, attemptedAt: at, problem: result.problem };
  const { tip, survivorsTip, blocks } = result;
  return { tip, survivorsTip, blocks, syncedAt: at, attemptedAt: at };
}

/** Of the store's entries, the blocks that go. */
export function blocksToDelete(present: readonly string[], keep: readonly string[]): string[] {
  return present.filter((name) => isBlockName(name) && !keep.includes(name));
}

/** How many of the newest `survivors` records are read to find a night `metrics` holds too. */
export const MUTANT_NIGHTS = 3;

export interface SurvivorNight {
  commit: string;
  runUrl: string;
  counts: Readonly<Record<string, ScopeCounts>>;
}

export interface ScoredRun {
  commit: string;
  runUrl: string;
  scores: ReadonlyMap<string, number>;
}

/**
 * Mutants per scope, from the newest night both branches hold: the gaps divided by
 * the share of mutants that got away. The deploy reads the same number from a local
 * mutation report, which the sync's container does not have.
 *
 * A score of 1 leaves nothing to divide by, so that scope has no number.
 */
export function mutantsOfNight(
  nights: readonly SurvivorNight[],
  runs: readonly ScoredRun[],
): Map<string, number> {
  const mutants = new Map<string, number>();
  for (const night of nights) {
    const run = runs.find((one) => one.commit === night.commit && one.runUrl === night.runUrl);
    if (run === undefined) continue;
    for (const [scope, counts] of Object.entries(night.counts)) {
      const score = run.scores.get(scope);
      if (score === undefined || score >= 1) continue;
      mutants.set(scope, Math.round((counts.survived + counts.noCoverage) / (1 - score)));
    }
    return mutants;
  }
  return mutants;
}
