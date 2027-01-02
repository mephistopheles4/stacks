/**
 * G39 — the trend record is fresh, or `pnpm deploy:site` says which series is not.
 *
 * **The record's age is a property of the tree, so this could not be a `pnpm
 * test` assertion.** A freshness check in the suite goes red on a quiet week,
 * and a contributor opening a pull request after ten idle days would meet a red
 * gate whose remedy — *restart the nightly* — is not a diff they can make. *A
 * stranger paying for your dead pipe is not a gate; it is a tax.* So the gate is
 * the **deploy refusal**, and this file drives it.
 *
 * ⚠️ **The slug names the property checked, not the consequence**: *the record
 * is fresh*, not *the deploy refuses*.
 *
 * G17 (`deploy-branch`)'s idiom, for the same reason it was invented: the
 * record this checkout happens to hold is not controllable, and testing only
 * the ambient one gets both directions wrong at once. `GIT_DIR` redirects
 * **which repository git reads** — the script is the real one, the check is the
 * real check, and git really does resolve the refs. Nothing is stubbed except
 * the record being asked about.
 *
 * ⚠️ **What this file cannot plant is the calendar.** The deploy has no way to
 * be told what day it is, so the bound's exact edge, and an empty record on any
 * day, are observed in `scripts/lib/metrics-read.test.ts` against the judgement
 * itself.
 *
 * See docs/gates.md, row G39 (metrics-freshness), and the section
 * on it below the tables.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DAY, GATED_SERIES } from '../scripts/lib/metrics-read.ts';
import { RECORD_DIR, STATE_FILE } from '../scripts/lib/metrics-record.ts';
import {
  COMPLEXITY_SERIES,
  COGNITIVE_SERIES,
  DUPLICATION_SERIES,
  renderMetrics,
  type RunFacts,
} from '../scripts/lib/metrics.ts';
import { subjectsBetween } from '../scripts/lib/pr-window.ts';
import { trendGate } from '../scripts/lib/trend-gate.ts';
import { serializeState } from '../scripts/lib/trend-state.ts';
import { expectFound, REPO_ROOT } from './repo.ts';

const NOW = Math.floor(Date.now() / 1000);

interface Planted {
  name: string;
  document: string;
}

/**
 * The complexity half of both fixtures below.
 *
 * ⚠️ **On the merge record too**, because both halves of `metrics.yml` write
 * it. A merge row carrying a runtime and nothing else was the shape this file
 * planted until the counts landed, and it stopped being a shape CI produces —
 * a fixture of a record that no longer exists proves the refusal against the
 * wrong world.
 */
const COGNITIVE = [
  { scope: 'packages/core/src', functions: 118, mass: 296, massOver15: 61, max: 24 },
];

const COMPLEXITY = [
  { scope: 'packages/core/src', functions: 120, mass: 340, massOver10: 88, max: 21 },
];

/**
 * The duplication half of both fixtures below.
 *
 * **On the merge record too**, for `COMPLEXITY`'s reason exactly: both halves of
 * `metrics.yml` write it, because the counter runs inside the emitter rather
 * than as a workflow step. A scope and a tree, because the scoped families
 * and the unlabelled tree families render differently and a fixture carrying
 * only the first would plant a record that is half of what CI writes.
 */
const DUPLICATION = {
  scopes: [
    {
      scope: 'packages/core/src',
      clones: 3,
      duplicatedLines: 46,
      ignoredLines: 0,
      totalLines: 2381,
    },
  ],
  tree: { clones: 34, duplicatedLines: 357, ignoredLines: 0, totalLines: 47_209 },
};

/** A nightly — every series the bound covers. */
function nightly(agoSeconds: number, sha = 'aaaaaaaa', overrides: Partial<RunFacts> = {}): Planted {
  const timestamp = NOW - agoSeconds;
  return {
    name: `${String(timestamp)}-${sha}.prom`,
    document: renderMetrics({
      timestamp,
      commit: sha.repeat(5),
      event: 'schedule',
      runUrl: 'https://github.com/mephistopheles4/stacks/actions/runs/1',
      // Nobody measured a window for a record this test invented.
      prWindow: 'unknown',
      expected: GATED_SERIES,
      mutationScore: [{ scope: 'packages/core/src', score: 0.7171 }],
      gateSuiteRuntime: 10,
      mutationRunRuntime: 1275,
      liveExclusions: { live: 0, declared: 27 },
      complexity: COMPLEXITY,
      duplication: DUPLICATION,
      cognitive: COGNITIVE,
      ...overrides,
    } satisfies RunFacts),
  };
}

/**
 * A merge row — the runtime and the complexity, duplication and cognitive counts,
 * which is what `push: main` legitimately writes. Still not a scored record: the mutation series are
 * nightly.
 */
function merge(agoSeconds: number, sha = 'bbbbbbbb', overrides: Partial<RunFacts> = {}): Planted {
  const timestamp = NOW - agoSeconds;
  return {
    name: `${String(timestamp)}-${sha}.prom`,
    document: renderMetrics({
      timestamp,
      commit: sha.repeat(5),
      event: 'push',
      runUrl: 'https://github.com/mephistopheles4/stacks/actions/runs/2',
      // Nobody measured a window for a record this test invented.
      prWindow: 'unknown',
      expected: [
        'gate-suite-runtime',
        ...COMPLEXITY_SERIES,
        ...DUPLICATION_SERIES,
        ...COGNITIVE_SERIES,
      ],
      gateSuiteRuntime: 9,
      complexity: COMPLEXITY,
      duplication: DUPLICATION,
      cognitive: COGNITIVE,
      ...overrides,
    } satisfies RunFacts),
  };
}

const scratch: string[] = [];

/**
 * A throwaway repository holding a planted record, for the child's git to read.
 *
 * `stored` is what the last sync imported, named by `.trend/state.json`, and
 * `branch` is what the `metrics` branch holds **now**. Passing different
 * sets is what makes the disambiguating fetch's two messages testable: they are
 * one symptom with opposite fixes, and the whole point of spending a request is
 * telling them apart.
 */
function repoWith(stored: readonly Planted[] | undefined, branch?: readonly Planted[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'stacks-metrics-'));
  scratch.push(dir);

  const git = (...args: string[]): void => {
    execFileSync('git', args, { cwd: dir, stdio: 'ignore', timeout: 60_000 });
  };
  const commit = (records: readonly Planted[]): string => {
    mkdirSync(join(dir, RECORD_DIR), { recursive: true });
    for (const record of records)
      writeFileSync(join(dir, RECORD_DIR, record.name), record.document, 'utf8');
    git('add', '-A');
    git(
      '-c',
      'user.name=gate',
      '-c',
      'user.email=gate@example.invalid',
      'commit',
      '--allow-empty',
      '-m',
      'records',
      '--quiet',
    );
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60_000,
    }).trim();
  };

  git('init', '--quiet');
  // The branch guard runs first and reads this repository too, so it has to be
  // one the deploy is allowed to publish from — otherwise every test here would
  // be observing G17's refusal instead of this one.
  git(
    '-c',
    'user.name=gate',
    '-c',
    'user.email=gate@example.invalid',
    'commit',
    '--allow-empty',
    '-m',
    'root',
    '--quiet',
  );
  git('branch', '-M', 'main');

  const imported = stored === undefined ? undefined : commit(stored);
  // Origin is this same repository, so the deploy's fetch of `main` and the probe
  // are real fetches of real branches and reach nothing outside the temp directory.
  git('remote', 'add', 'origin', dir);
  if (branch !== undefined) git('branch', 'metrics', commit(branch));
  if (imported !== undefined) plantState(dir, imported);
  return dir;
}

/** What a good sync leaves behind: the tip it imported. After the commits, so none holds it. */
function plantState(repo: string, tip: string): void {
  mkdirSync(join(repo, '.trend'), { recursive: true });
  writeFileSync(join(repo, '.trend', STATE_FILE), serializeState({ tip, imported: [] }), 'utf8');
}

function gitIn(repo: string, ...args: string[]): void {
  const identity = ['-c', 'user.name=gate', '-c', 'user.email=gate@example.invalid'];
  execFileSync('git', [...identity, ...args], { cwd: repo, stdio: 'ignore', timeout: 60_000 });
}

afterAll(() => {
  for (const dir of scratch) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* Windows holds a handle inside .git a moment longer; the OS sweeps it. */
    }
  }
});

/**
 * Runs the deploy far enough to see the record decision, and no further.
 *
 * STACKS_VAULT points at nothing, which is the refusal immediately after this
 * check — so whatever it decides, the script stops before it can run a gate,
 * stage a build or reach the network.
 */
function deploy(repo: string, args: readonly string[] = []): { status: number; output: string } {
  const result = spawnSync(
    process.execPath,
    ['--import', 'tsx', join(REPO_ROOT, 'scripts', 'deploy.ts'), ...args],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: SPAWN_BUDGET_MS,
      env: {
        ...process.env,
        SITE_URL: 'https://example.invalid',
        // The zone holding the invented host, set so a zone in this machine's .env is never read.
        STACKS_ZONE: 'example.invalid',
        STACKS_VAULT: join(REPO_ROOT, 'no-such-vault-for-this-gate'),
        GIT_DIR: join(repo, '.git'),
        GIT_WORK_TREE: repo,
      },
    },
  );
  if (result.error) throw result.error;
  return { status: result.status ?? -1, output: `${result.stdout}${result.stderr}` };
}

/**
 * The budget of every test that calls {@link deploy}, set on each `describe`
 * below rather than suite-wide (#437).
 *
 * ⚠️ **Vitest's 5000ms default is too small for a cold `tsx` start.** Alone the
 * file runs about 1.7s a test. Under the full suite these tests were measured at
 * 5.1s and 5.3s on an idle machine, and at 6.9s, 7.5s and 9.8s under load. They
 * took 31s to 45s on 2026-10-11, while the machine was paging: committed memory
 * was at its limit and a leaking driver held about 60GB of kernel pool. That
 * worst case is a sick machine's, not a healthy one's, and a deploy can still
 * meet it.
 * Each overrun turned `pnpm test` red, and `pnpm deploy:site` runs that before
 * it builds, so it blocked the deploy too.
 *
 * ⚠️ **This budget cannot stop a hang, so it only needs to clear a slow run.**
 * `spawnSync` blocks the worker, and Vitest marks the test failed only after the
 * child exits. A tight number therefore catches nothing and turns a slow,
 * correct run red. 120s is well over twice the 45s worst case. It is the same
 * budget G17 (`deploy-branch`) and N65 (`micromark-build`) give the same cold
 * start.
 */
const SPAWN_BUDGET_MS = 120_000;

/** One ref of a scratch repository, or `''` where there is no such ref. */
function refAt(repo: string, ref: string): string {
  const result = spawnSync('git', ['rev-parse', '--verify', '--quiet', ref], {
    cwd: repo,
    encoding: 'utf8',
    timeout: 60_000,
  });
  if (result.error) throw result.error;
  return result.status === 0 ? result.stdout.trim() : '';
}

/** The vault refusal — proof the run got past the record check. */
const PAST_THE_CHECK = 'STACKS_VAULT points at nothing';

/**
 * The deploy stopped **here**, rather than somewhere later.
 *
 * ⚠️ **An exit code alone asserts nothing in this harness, and that was found
 * by planting it.** The sentinel that proves a run got past this check is
 * itself a refusal, so `status === 1` is true of a script that ignored the
 * record entirely and fell over on the vault a line later. Deleting the
 * refusal — printing the message and carrying on — left every exit-code
 * assertion here green. The discriminating fact is that the vault refusal was
 * **never reached**, which is G17's own idiom two rows down.
 */
function expectRefused(status: number, output: string): void {
  expect(status).toBe(1);
  expect(
    output,
    'the deploy must stop at the record, not carry on and fail at the next check',
  ).not.toContain(PAST_THE_CHECK);
}

/**
 * Step 0b asked directly, over a scratch repository: what the run prints and
 * what it does next. Three tests below start the whole script to see it wired
 * in (a fresh record passes, `--dry-run` refuses, `--check-only` warns and
 * carries on); the rest ask this, because a cold tsx start costs seconds
 * (STACKS-34, after grimoire's GRIM-493).
 */
function gate(repo: string, checkOnly = false): { kind: string; output: string } {
  const { lines, outcome } = trendGate({
    cwd: repo,
    now: NOW,
    run: { kind: 'none' },
    checkOnly,
    stopAfterRecord: false,
  });
  const message = 'message' in outcome ? outcome.message : '';
  return { kind: outcome.kind, output: [...lines, message].join('\n') };
}

describe('G39 — the harness reaches the check at all', { timeout: SPAWN_BUDGET_MS }, () => {
  it('gets past a fresh record, and prints it', () => {
    // Without this every assertion below would still be comparing strings: a
    // syntax error or a missing import fails earlier, and the tests expecting a
    // refusal would pass for the wrong reason.
    const { output } = deploy(repoWith([nightly(3600)]));

    expect(output, 'a fresh record must not be what stops the deploy').toContain(PAST_THE_CHECK);
    expect(output).toContain('trend record');
    expect(output).toContain('71.71%');
    expect(output).not.toContain('is stale');
  });

  it('plants a record the writer would actually write', () => {
    // The documents here come from `renderMetrics`, so a parser tested against
    // them is agreeing with the writer rather than with this file's author.
    expectFound([...GATED_SERIES], 'series the bound covers', 20);
    expect(nightly(0).document).toContain('# EOF');
  });
});

describe(
  'G39 — per-series, because the record is not one number',
  { timeout: SPAWN_BUDGET_MS },
  () => {
    it('refuses on a nightly four days back, naming which series is stale', () => {
      // The merge row on top is the failure an aggregate check cannot see: the
      // newest row in the store is minutes old and three quarters of the
      // instrument has been dead since Saturday.
      const { kind, output } = gate(repoWith([nightly(4 * DAY), merge(600)]));

      expect(kind).toBe('refuse');
      expect(output).toContain('the trend record is stale');
      expect(output).toContain('mutation-score');
      expect(output).toContain('mutation-run-runtime');
      expect(output).toContain('live-exclusions');
      // The series that is fine must not be named, or "which series" means
      // nothing and the refusal is an aggregate one wearing a list.
      expect(output).not.toContain('gate-suite-runtime ');
      expect(output).toContain('4 days ago');
    });

    it('refuses a series with no sample at all exactly as a stale one', () => {
      const { kind, output } = gate(repoWith([merge(600, 'bbbbbbbb', { complexity: undefined })]));

      expect(kind).toBe('refuse');
      expect(output).toContain('no sample at all');
      expect(output).toContain('mutation-score');
    });

    it('refuses when only the counts have gone quiet', () => {
      // The complexity half is the one a working pipeline hides best: both events
      // write it, so a merge every hour keeps the newest row minutes old while
      // the counter itself has been failing since Saturday. Everything else here
      // is ten minutes old and green.
      const { kind, output } = gate(
        repoWith([
          nightly(600, 'cccccccc', { complexity: undefined }),
          merge(600, 'dddddddd', { complexity: undefined }),
          nightly(4 * DAY, 'eeeeeeee'),
        ]),
      );

      expect(kind).toBe('refuse');
      expect(output).toContain('the trend record is stale');
      expect(output).toContain('complexity-max');
      expect(output).toContain('complexity-functions');
      expect(output).toContain('complexity-mass');
      expect(output).toContain('complexity-mass-over-10');
      expect(output).toContain('4 days ago');
      // The healthy half must stay unnamed, or the refusal is an aggregate one
      // wearing a list — the whole cost per-series staleness was paid for.
      expect(output).not.toContain('mutation-score ');
      expect(output).not.toContain('gate-suite-runtime ');
    });

    it('does not refuse a deploy for a flag, which is the point of ADR-0064', () => {
      // ⚠️ `--dry-run` publishes nothing, and still cannot clear this. Asserted
      // beside the refusal above so the two readings of the same flag stay in one
      // place: it changes what happens *after* the checks, never whether they run.
      const fresh = gate(repoWith([nightly(600), merge(300)]));

      expect(fresh.kind).toBe('go');
      expect(fresh.output).not.toContain('the trend record is stale');
    });
  },
);

describe('G39 — one fetch, two messages', { timeout: SPAWN_BUDGET_MS }, () => {
  it('sends you to the sync when the branch has rows the store lacks', () => {
    const repo = repoWith([nightly(4 * DAY)], [nightly(4 * DAY), nightly(600, 'cccccccc')]);
    const tracked = 'refs/remotes/origin/metrics';
    gitIn(repo, 'update-ref', tracked, 'refs/heads/metrics~1');
    const before = refAt(repo, tracked);
    expect(before).not.toBe(refAt(repo, 'refs/heads/metrics'));

    // Twice, because the first run fetches: a refusal that clears by being hit twice
    // teaches you to get past it (ADR-0060).
    for (const { kind, output } of [gate(repo), gate(repo)]) {
      expect(kind).toBe('refuse');
      expect(output).toContain('pnpm trend:sync');
      expect(output).not.toContain('actions/workflows/metrics.yml');
    }
    expect(refAt(repo, tracked), 'the probe has a ref of its own').toBe(before);
  });

  it('judges what was imported, whatever a fetch brought since', () => {
    const repo = repoWith([nightly(4 * DAY)], [nightly(4 * DAY), nightly(600, 'cccccccc')]);
    gitIn(repo, 'fetch', 'origin', '+refs/heads/metrics:refs/remotes/origin/metrics');
    expect(refAt(repo, 'refs/remotes/origin/metrics'), 'the fetch must have moved it').toBe(
      refAt(repo, 'refs/heads/metrics'),
    );

    const { kind, output } = gate(repo);
    expect(kind).toBe('refuse');
    expect(output).toContain('4 days ago');
  });

  it("judges the main checkout's store from a linked worktree", () => {
    const repo = repoWith([nightly(600)]);
    const linked = `${repo}-linked`;
    scratch.push(linked);
    gitIn(repo, 'worktree', 'add', '--detach', linked);

    expect(gate(linked).kind).toBe('go');
  });

  it('sends you to Actions when the branch is no fresher', () => {
    // Same symptom, opposite fix. Getting this backwards sends somebody to look
    // at CI while their own store is the thing that is behind.
    const stale = [nightly(4 * DAY)];
    const { kind, output } = gate(repoWith(stale, stale));

    expect(kind).toBe('refuse');
    expect(output).toContain('actions/workflows/metrics.yml');
    expect(output).toContain('nightly');
  });

  it('leaves the question open when there is no branch to ask', () => {
    const { output } = gate(repoWith([nightly(4 * DAY)]));

    expect(output).toContain('could not be reached');
  });
});

describe('G39 — the window between two scored runs', { timeout: SPAWN_BUDGET_MS }, () => {
  const same = (hash: string) => hash;
  // Every label below names the same commit, so only the check on the label can
  // make the window unknown.
  it.each([
    ['two commit hashes', same, same, 'window   []'],
    ['a name in the newer record', () => 'main', same, 'window   unknown'],
    ['a name in the older record', same, () => 'main', 'window   unknown'],
    ['a hash with text after it', same, (hash: string) => `${hash}~0`, 'window   unknown'],
    ['a hash with text before it', same, (hash: string) => `x-0-g${hash}`, 'window   unknown'],
  ])('reads %s', (_what, newer, older, printed) => {
    const repo = repoWith([nightly(3 * DAY, 'cccccccc')]);
    const hash = refAt(repo, 'main');
    for (const record of [
      nightly(3600, 'aaaaaaaa', { commit: newer(hash) }),
      nightly(DAY, 'bbbbbbbb', { commit: older(hash) }),
    ])
      writeFileSync(join(repo, RECORD_DIR, record.name), record.document, 'utf8');
    gitIn(repo, 'add', RECORD_DIR);
    gitIn(repo, 'commit', '--quiet', '-m', 'records');
    plantState(repo, refAt(repo, 'HEAD'));

    expect(gate(repo).output).toContain(printed);
  });
});

describe('G39 — the window a record carries', { timeout: SPAWN_BUDGET_MS }, () => {
  const same = (hash: string) => hash;
  it.each([
    ['two commit hashes', same, same, ['']],
    ['a name as the earlier commit', () => 'main', same, undefined],
    ['a name as the later commit', same, () => 'main', undefined],
    ['a short hash', (hash: string) => hash.slice(0, 39), same, undefined],
    ['a hash with one more character', (hash: string) => `${hash}\0`, same, undefined],
  ])('reads %s', (_what, previous, head, subjects) => {
    const repo = repoWith([nightly(DAY, 'aaaaaaaa')]);
    const hash = refAt(repo, 'main');

    expect(subjectsBetween(previous(hash), head(hash), repo)).toEqual(subjects);
  });
});

describe('G39 — an empty record', { timeout: SPAWN_BUDGET_MS }, () => {
  it('refuses a store that has never held one, and says so', () => {
    const { kind, output } = gate(repoWith(undefined));

    expect(kind).toBe('refuse');
    expect(output).toContain('no record in the local store');
    expect(output).toContain('no metrics record has arrived');
  });
});

describe('G39 — which flags clear it', { timeout: SPAWN_BUDGET_MS }, () => {
  it('refuses under --dry-run, which is the honest way to watch it fail', () => {
    const { status, output } = deploy(repoWith([merge(600)]), ['--dry-run']);

    expectRefused(status, output);
    expect(output).toContain('the trend record is stale');
  });

  it('reports instead of refusing under --check-only, which uploads nothing', () => {
    const { output } = deploy(repoWith([merge(600)]), ['--check-only']);

    expect(output).toContain('the trend record is stale');
    expect(output, '--check-only must reach the check it reports on').toContain(PAST_THE_CHECK);
    expect(gate(repoWith([merge(600)]), true).kind).toBe('warn');
  });
});
