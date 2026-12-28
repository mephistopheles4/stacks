import { describe, expect, it } from 'vitest';
import {
  blocksToDelete,
  isBlockName,
  mutantsOfNight,
  parseState,
  rewrittenBranch,
  serializeState,
  stateAfter,
  withoutTips,
  type History,
  type StoreState,
} from './trend-state.ts';

const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);
const OTHER = 'c'.repeat(40);
const BLOCK = '01MAXFKQSJPC73Z0E037114GJF';
const NEXT_BLOCK = '01MAXFKQVEYJEVCCB1ZB1Y3Y36';
const STATUS_BLOCK = '01MAXFKRVHFKF7RZBZGS33WMP9';

const GOOD: StoreState = {
  tip: OLD,
  survivorsTip: OTHER,
  blocks: [BLOCK],
  syncedAt: 100,
  attemptedAt: 100,
};

describe('the trend store state file', () => {
  it('round-trips every field a round writes', () => {
    const state: StoreState = { ...GOOD, problem: 'failed' };
    expect(parseState(serializeState(state))).toEqual(state);
  });

  it('keeps the tip of a file written before the sync ran by itself', () => {
    const before = JSON.stringify({ tip: OLD, imported: ['1-a.prom'], renovations: ['d'] });
    expect(parseState(before)).toStrictEqual({ tip: OLD, blocks: [] });
  });

  it('reads an empty object as never synced', () => {
    expect(parseState('{}')).toStrictEqual({ blocks: [] });
  });

  it.each([
    ['not JSON', '{not json'],
    ['not an object', '"text"'],
    ['null', 'null'],
    ['a tip that is no commit id', '{"tip":"--upload-pack=x"}'],
    ['a longer text holding a commit id', JSON.stringify({ tip: `${OLD}0` })],
    ['a survivors tip that is no commit id', '{"survivorsTip":7}'],
    ['a block that is a path', '{"blocks":["../../repo"]}'],
    ['blocks that are no list', '{"blocks":"01MAXFKQSJPC73Z0E037114GJF"}'],
    ['a time that is text', '{"syncedAt":"yesterday"}'],
    ['a problem nobody named', '{"problem":"other"}'],
  ])('is undefined for %s, so nothing is guessed', (_, text) => {
    expect(parseState(text)).toBeUndefined();
  });

  it('forgets both tips and nothing else when the owner accepts the history', () => {
    expect(withoutTips({ ...GOOD, problem: 'metrics-rewritten' })).toStrictEqual({
      blocks: [BLOCK],
      syncedAt: 100,
      attemptedAt: 100,
      problem: 'metrics-rewritten',
    });
  });
});

describe('rewrittenBranch — whether a history was replaced since the last good sync', () => {
  const history = (holds: string[], line: [string, string][]): History => ({
    holds: (commit) => holds.includes(commit),
    descends: (from, to) => line.some(([a, b]) => a === from && b === to),
  });
  const tips = { metrics: NEW, survivors: OTHER };

  it('is quiet when both branches only grew', () => {
    const grew = history([OLD, OTHER], [[OLD, NEW]]);
    expect(rewrittenBranch(GOOD, tips, grew)).toBeUndefined();
  });

  it('is quiet on a first sync, which has no old tip to compare', () => {
    expect(rewrittenBranch({ blocks: [] }, tips, history([], []))).toBeUndefined();
  });

  it('names metrics when its old tip is no ancestor', () => {
    expect(rewrittenBranch(GOOD, tips, history([OLD, OTHER], []))).toBe('metrics-rewritten');
  });

  it('names survivors when its old tip is no ancestor', () => {
    const state = { ...GOOD, tip: NEW, survivorsTip: OLD };
    expect(rewrittenBranch(state, tips, history([OLD, NEW], []))).toBe('survivors-rewritten');
  });

  it('counts an old tip that is missing from the clone as rewritten', () => {
    // `descends` would say yes: the missing commit is asked about first.
    expect(rewrittenBranch(GOOD, tips, history([OTHER], [[OLD, NEW]]))).toBe('metrics-rewritten');
  });
});

describe('stateAfter — what a round leaves behind', () => {
  it('moves everything after a good round, and clears the problem', () => {
    const after = stateAfter({ ...GOOD, problem: 'failed' }, 200, {
      kind: 'good',
      tip: NEW,
      survivorsTip: NEW,
      blocks: [NEXT_BLOCK],
    });
    expect(after).toStrictEqual({
      tip: NEW,
      survivorsTip: NEW,
      blocks: [NEXT_BLOCK],
      syncedAt: 200,
      attemptedAt: 200,
    });
  });

  it('moves only the attempt and the problem after a bad one', () => {
    expect(stateAfter(GOOD, 200, { kind: 'bad', problem: 'failed' })).toStrictEqual({
      ...GOOD,
      attemptedAt: 200,
      problem: 'failed',
    });
  });
});

describe('the blocks on disk', () => {
  it('knows a block from everything else Prometheus keeps beside it', () => {
    expect(isBlockName(BLOCK)).toBe(true);
    for (const name of ['wal', 'chunks_head', 'lock', `${BLOCK}.tmp-for-creation`, `x${BLOCK}`]) {
      expect(isBlockName(name)).toBe(false);
    }
  });

  it('deletes every block that is not kept, and nothing that is not a block', () => {
    expect(
      blocksToDelete(['wal', BLOCK, NEXT_BLOCK, STATUS_BLOCK], [NEXT_BLOCK, STATUS_BLOCK]),
    ).toEqual([BLOCK]);
  });
});

describe('mutantsOfNight — how many mutants each scope holds, without a local report', () => {
  const night = {
    commit: NEW,
    runUrl: 'https://example.invalid/2',
    counts: {
      core: { survived: 20, noCoverage: 5 },
      done: { survived: 0, noCoverage: 0 },
      gone: { survived: 3, noCoverage: 0 },
    },
  };
  const run = (commit: string, runUrl: string, scores: [string, number][]) => ({
    commit,
    runUrl,
    scores: new Map(scores),
  });

  it('is the gaps over the share that got away, as a whole number', () => {
    // 25 of 90 got away. The share is short of digits, so the plain division gives 89.99.
    const runs = [run(NEW, night.runUrl, [['core', 0.7222]])];
    expect([...mutantsOfNight([night], runs)]).toEqual([['core', 90]]);
  });

  it('leaves out a scope with a score of 1, whose count is unknown', () => {
    const runs = [run(NEW, night.runUrl, [['done', 1]])];
    expect(mutantsOfNight([night], runs).size).toBe(0);
  });

  it('takes the newest night that both branches hold', () => {
    const older = { ...night, commit: OLD, runUrl: 'https://example.invalid/1' };
    const oldRun = run(OLD, older.runUrl, [['core', 0.5]]);
    const newRun = run(NEW, night.runUrl, [['core', 0.75]]);
    expect([...mutantsOfNight([night, older], [newRun, oldRun])]).toEqual([['core', 100]]);
    expect([...mutantsOfNight([night, older], [oldRun])]).toEqual([['core', 50]]);
  });

  it('never pairs two runs of one commit with each other', () => {
    const runs = [run(NEW, 'https://example.invalid/9', [['core', 0.5]])];
    expect(mutantsOfNight([night], runs).size).toBe(0);
  });
});
