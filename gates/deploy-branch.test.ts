/**
 * G17 — `pnpm deploy:site` publishes `main`, or says why not.
 *
 * Until worktrees, "am I on the right branch" answered itself: there was one
 * checkout and you were standing in it. Now there can be four, each on a
 * different branch, each with a shell open — and they all read the same `.env`,
 * so every one of them has SITE_URL and a Cloudflare login and can publish to the
 * live domain with a command that looks identical from all four.
 *
 * ADR-0019 already accepts that the live site may drift from `main`.
 * That was about *when* you deploy, with one place to deploy from. This is
 * about publishing a branch nobody has reviewed to the address people have,
 * which is the asymmetry this project keeps meeting: refusing wrongly costs one
 * flag, publishing wrongly is live and may already have been crawled.
 *
 * Driven through the real script rather than a extracted copy of its rule. A
 * guard that is unit-tested in isolation and not actually wired in is precisely
 * the failure this repo's reverse-asserts exist to catch.
 *
 * See docs/gates.md, row G17 (deploy-branch).
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { GATED_SERIES } from '../scripts/lib/metrics-read.ts';
import { RECORD_DIR, STATE_FILE } from '../scripts/lib/metrics-record.ts';
import { renderMetrics, type RunFacts } from '../scripts/lib/metrics.ts';
import { branchDecision } from '../scripts/lib/deploy-branch.ts';
import { gitOutput } from '../scripts/lib/git.ts';
import { serializeState } from '../scripts/lib/trend-state.ts';
import { readRepoFile, REPO_ROOT } from './repo.ts';

/**
 * A nightly record written a minute ago — every gated series, so G39
 * (`metrics-freshness`) has nothing to refuse on.
 *
 * ⚠️ **This gate expired once without it.** The freshness check runs *before*
 * the vault refusal this file uses as its sentinel, and for three days after
 * the spine landed it let an empty store through as the dated bootstrap. On
 * day three every scratch repository here — which held no record at all —
 * became a stale one, and four rows went red on a calendar rather than a diff:
 * on `main`, on every pull request, and on the nightly whose record would have
 * cleared it, which runs this suite first and so could not write one. G39's
 * own header had named the trap — *a green that quietly becomes false three
 * days after the spine landed* — for its own assertions, and this file was the
 * one it did not reach.
 */
function freshNightly(): { name: string; document: string } {
  const timestamp = Math.floor(Date.now() / 1000) - 60;
  const sha = 'cccccccc';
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
      // ⚠️ Every CI-written series, or this record is not fresh — `GATED_SERIES`
      // covers whatever `TREND_SERIES` holds, so a series added anywhere lands
      // here. That is the same trap this file's header records, arriving by a
      // different route: not a calendar this time, but a list that grew.
      complexity: [
        { scope: 'packages/core/src', functions: 120, mass: 340, massOver10: 88, max: 21 },
      ],
      duplication: {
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
      },
      // ⚠️ And the cognitive four — the same trap by the same route: `GATED_SERIES`
      // grew, so a record planted without them is stale on arrival and every
      // assertion below observes the freshness refusal instead of the branch guard.
      cognitive: [
        { scope: 'packages/core/src', functions: 118, mass: 296, massOver15: 61, max: 24 },
      ],
    } satisfies RunFacts),
  };
}

/**
 * A throwaway repository sitting on `branch`, for the child's git to answer
 * from instead of this one.
 *
 * Needed because the branch this suite happens to be running on is not
 * controllable, and testing only the ambient one gets both directions wrong at
 * once: CI runs on `pull_request` and so is never on `main`, while the owner
 * mostly is — so the refusal would be the only thing ever exercised in CI, and
 * on `main` the gate would quietly assert nothing at all. A gate that goes
 * inert on the branch it protects is the vacuous-green trap this repo built
 * `expectFound` for.
 *
 * `GIT_DIR` redirects only *which repository git reads*. The script is the real
 * one, the guard is the real guard, and git really does resolve the branch —
 * nothing is stubbed except the checkout being asked about.
 *
 * It also carries a fresh trend record, named by `.trend/state.json` as a sync
 * leaves it and planted as G39 plants it, so the run that crosses the branch
 * guard reaches the vault refusal rather than the freshness one. Each test here wants to observe one
 * decision, and this is the other decision on the path to the sentinel.
 */
function repoOn(branch: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'stacks-branch-'));
  const git = (...args: string[]): void => {
    execFileSync('git', args, { cwd: dir, stdio: 'ignore', timeout: 60_000 });
  };
  const commit = (message: string): string => {
    git('add', '-A');
    git(
      '-c',
      'user.name=gate',
      '-c',
      'user.email=gate@example.invalid',
      'commit',
      '--allow-empty',
      '-m',
      message,
      '--quiet',
    );
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60_000,
    }).trim();
  };
  git('init', '--quiet');
  // An unborn branch has no HEAD to abbreviate — `rev-parse` fails, and the
  // guard treats a git failure as "not a checkout" and allows the deploy. So
  // the repo needs a commit before the branch name means anything.
  writeFileSync(join(dir, 'tracked.txt'), 'committed');
  commit('branch fixture');
  git('branch', '-M', branch);
  // Its own origin, so the deploy fetches a real main and reaches nothing outside this folder.
  git('remote', 'add', 'origin', dir);

  const record = freshNightly();
  mkdirSync(join(dir, RECORD_DIR), { recursive: true });
  writeFileSync(join(dir, RECORD_DIR, record.name), record.document, 'utf8');
  const tip = commit('records');
  // The record is not on the branch under test: the working tree goes back to the
  // fixture it was, and HEAD stays on `branch`.
  git('reset', '--hard', '--quiet', 'HEAD~1');
  mkdirSync(join(dir, '.trend'), { recursive: true });
  writeFileSync(join(dir, '.trend', STATE_FILE), serializeState({ tip, imported: [] }), 'utf8');
  return dir;
}

const ON_MAIN = repoOn('main');
const OFF_MAIN = repoOn('some-feature');

afterAll(() => {
  for (const dir of [ON_MAIN, OFF_MAIN]) {
    // Windows will refuse while a handle inside .git is still closing, and a
    // few kilobytes left in the OS temp directory is not worth failing a gate
    // over — it is swept by the OS and by nothing this project owns.
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* empty */
    }
  }
});

/**
 * Runs the deploy script far enough to see the branch decision, and no further.
 *
 * STACKS_VAULT points at nothing, which is the check immediately after the
 * branch guard — so whatever the guard decides, the script stops before it can
 * run a gate, stage a build or reach the network. A real environment variable
 * beats `.env`, so this holds on a machine that has a working deploy configured
 * and on CI, which has no `.env` at all.
 */
function deploy(
  options: {
    repo?: string;
    args?: readonly string[];
    script?: 'deploy.ts' | 'deploy-ask.ts';
    env?: Record<string, string>;
  } = {},
): {
  status: number;
  output: string;
} {
  const result = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      join(REPO_ROOT, 'scripts', options.script ?? 'deploy.ts'),
      ...(options.args ?? []),
    ],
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
        // Absent, the guard reads this checkout — which is what the last test
        // here wants and what every other test here must not depend on.
        ...(options.repo === undefined
          ? {}
          : { GIT_DIR: join(options.repo, '.git'), GIT_WORK_TREE: options.repo }),
        ...options.env,
      },
    },
  );
  if (result.error) throw result.error;
  return { status: result.status ?? -1, output: `${result.stdout}${result.stderr}` };
}

function currentBranch(): string {
  return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 60_000,
  }).trim();
}

/** The vault refusal — proof the run got past the branch guard. */
const PAST_THE_GUARD = 'STACKS_VAULT points at nothing';

/**
 * The trend-record line — proof the run got past the branch guard on a
 * checkout this file cannot plant a record into.
 *
 * Step 0b prints this before it judges anything, so it appears whether the
 * record is fresh, stale or absent; and the guard's `fail()` never returns, so
 * seeing it at all means the guard allowed the run. That makes it the sentinel
 * for the two tests here that read the real checkout, where `PAST_THE_GUARD`
 * lies past a check the environment decides.
 */
const PAST_THE_STEP = 'trend record —';

/**
 * The designed stop's own line — printed only when `--stop-after-record` ends
 * the run, straight after the step-0b line and before anything judges it.
 */
const STOPPED_ON_PURPOSE = '--stop-after-record:';

/**
 * The budget of the tests below that spawn `scripts/deploy.ts` through a cold
 * `tsx` start (#437). Alone each runs in under 2s. Under the full suite "takes
 * --any-branch as the override" overran Vitest's 5000ms default at 6.1s on an
 * idle machine. While the machine was paging under a kernel memory leak, spawns
 * here and in G39 (`metrics-freshness`) took 31s to 45s; G39 has the detail.
 *
 * ⚠️ **This budget cannot stop a hang, so it only needs to clear a slow run.**
 * `spawnSync` blocks the worker, and Vitest marks the test failed only after the
 * child exits. A tight number therefore catches nothing and turns a slow,
 * correct run red. 120s is well over twice the 45s worst case, and it is the
 * budget every cold `tsx` spawn in the suite carries.
 */
const SPAWN_BUDGET_MS = 120_000;

describe('G17 — deploy publishes main', { timeout: SPAWN_BUDGET_MS }, () => {
  it('reaches the branch decision at all', () => {
    // Everything below distinguishes two messages. If the script began failing
    // earlier — a syntax error, a missing import — every assertion would still
    // be comparing strings, and the ones expecting a refusal would pass for the
    // wrong reason.
    expect(deploy({ repo: ON_MAIN }).output).toContain(PAST_THE_GUARD);
  });

  it('lets main through', () => {
    const { output } = deploy({ repo: ON_MAIN });

    expect(output, 'on main, the guard must not be what stops the deploy').toContain(
      PAST_THE_GUARD,
    );
    expect(output).not.toContain('not main');
  });

  it('refuses anything else, and says which branch and how to override', () => {
    const { status, output } = deploy({ repo: OFF_MAIN });

    expect(status).toBe(1);
    expect(output).toContain('not main');
    // Naming the branch is what proves the guard read one rather than matching
    // a constant — and a bare "wrong branch" leaves you checking which.
    expect(output).toContain('some-feature');
    expect(output, 'a refusal has to say how to override it').toContain('--any-branch');
    expect(output).not.toContain(PAST_THE_GUARD);
  });

  // The cases below ask `branchDecision` directly: the two above, and the two
  // on the real checkout below, are the ones that start the script and see the
  // decision wired in. A cold tsx start costs seconds, and this file made
  // thirteen of them (STACKS-34, after grimoire's GRIM-493).
  const SITE = 'https://example.invalid';
  const offMain = () => 'some-feature';
  const NONE = { dryRun: false, checkOnly: false, anyBranch: false, stopAfterRecord: false };

  it('refuses a detached HEAD, which has no name to record', () => {
    const detached = repoOn('doomed');
    execFileSync('git', ['checkout', '--detach', '--quiet'], {
      cwd: detached,
      stdio: 'ignore',
      timeout: 60_000,
    });
    const read = () => gitOutput(['rev-parse', '--abbrev-ref', 'HEAD'], detached);

    const decision = branchDecision(NONE, read, SITE);
    rmSync(detached, { recursive: true, force: true });
    expect(decision.kind).toBe('refuse');
    expect(decision.kind === 'refuse' && decision.message).toContain('detached HEAD');
  });

  it('exempts --dry-run and --check-only, which upload nothing, without reading git', () => {
    // A dry run from a feature branch is exactly how someone checks this path
    // before merging it, so blocking it would punish the careful case.
    const unread = () => {
      throw new Error('the branch was read');
    };
    expect(branchDecision({ ...NONE, dryRun: true }, unread, SITE)).toEqual({ kind: 'skip' });
    expect(branchDecision({ ...NONE, checkOnly: true }, unread, SITE)).toEqual({ kind: 'skip' });
  });

  it('takes --any-branch as the override, and nothing that merely resembles it', () => {
    expect(branchDecision({ ...NONE, anyBranch: true }, offMain, SITE)).toEqual({
      kind: 'override',
      line: '--any-branch: publishing a branch other than main, deliberately',
    });

    // An override you can stumble into is not one. These are what a
    // half-remembered flag becomes, all on one run: each is refused by name.
    const { status, output } = deploy({
      repo: OFF_MAIN,
      args: ['--any', '--branch', '--anybranch', '--any_branch'],
    });
    expect(status).toBe(1);
    expect(output).toContain('"--any", "--branch", "--anybranch", "--any_branch"');
    expect(output).not.toContain(PAST_THE_STEP);
  });

  it('refuses an option it does not know before anything else runs, on main too', () => {
    const { status, output } = deploy({ repo: ON_MAIN, args: ['--dry-rn'] });
    expect(status).toBe(1);
    expect(output).toContain('"--dry-rn"');
    expect(output).toContain('--dry-run');
    expect(output).not.toContain(PAST_THE_STEP);
  });

  describe('unsaved changes and a main that is not GitHub’s', () => {
    const git = (cwd: string, ...args: string[]): void => {
      execFileSync('git', args, { cwd, stdio: 'ignore', timeout: 60_000 });
    };
    /** A checkout on `main` with one file changed since its last commit. */
    const unsaved = (): string => {
      const dir = repoOn('main');
      planted.push(dir);
      writeFileSync(join(dir, 'tracked.txt'), 'changed');
      return dir;
    };
    /** A checkout whose `main` is not the `main` its origin has. */
    const outOfDate = (): string => {
      const [dir, origin] = [repoOn('main'), repoOn('main')];
      planted.push(dir, origin);
      // The two were made in the same second, so give origin a commit of its own.
      git(
        origin,
        ...['-c', 'user.name=gate', '-c', 'user.email=gate@example.invalid'],
        ...['commit', '--allow-empty', '--quiet', '-m', 'merged since'],
      );
      git(dir, 'remote', 'set-url', 'origin', origin);
      return dir;
    };
    const planted: string[] = [];
    afterAll(() => {
      for (const dir of planted) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    });

    it('stops a deploy on either, before the trend record', () => {
      for (const [repo, says] of [
        [unsaved(), 'not committed'],
        [outOfDate(), 'not the main on GitHub'],
      ] as const) {
        const { status, output } = deploy({ repo });
        expect(status).toBe(1);
        expect(output).toContain(`FAILED: `);
        expect(output).toContain(says);
        expect(output).not.toContain(PAST_THE_STEP);
      }
    });

    it('is said and not refused under --dry-run and --check-only', () => {
      const repo = unsaved();
      for (const option of ['--dry-run', '--check-only']) {
        const { output } = deploy({ repo, args: [option] });
        expect(output, option).toContain('a deploy would stop here: files here have changes');
        expect(output, option).toContain(PAST_THE_STEP);
      }
    });

    it('stops deploy:ask too, and is only said by its dry run', () => {
      // No SITE_URL, so a run past this check ends at the next one and never reaches `cf`.
      const env = { SITE_URL: '', STACKS_ZONE: '' };
      const repo = unsaved();
      const refused = deploy({ repo, script: 'deploy-ask.ts', env });
      expect(refused.status).toBe(1);
      expect(refused.output).toContain('FAILED: files here have changes');

      const said = deploy({ repo, script: 'deploy-ask.ts', env, args: ['--dry-run'] });
      expect(said.output).toContain('a deploy would stop here: files here have changes');
      expect(said.output).toContain('FAILED: ');
    });
  });

  it('lets deploy:ask --ai-off past a GitHub that does not answer, never past unsaved changes', () => {
    // No SITE_URL, so a run past this check ends at the next one and never reaches `cf`.
    const env = { SITE_URL: '', STACKS_ZONE: '' };
    const repo = repoOn('main');
    execFileSync('git', ['remote', 'set-url', 'origin', join(repo, 'gone')], {
      cwd: repo,
      timeout: 60_000,
    });
    const ask = (...args: string[]) => deploy({ repo, script: 'deploy-ask.ts', env, args }).output;

    expect(ask()).toContain('FAILED: GitHub did not say');
    const off = ask('--ai-off');
    expect(off).not.toContain('GitHub did not say');
    expect(off).toContain('SITE_URL');
    writeFileSync(join(repo, 'tracked.txt'), 'changed');
    expect(ask('--ai-off')).toContain('FAILED: files here have changes');
    rmSync(repo, { recursive: true, force: true, maxRetries: 5 });
  });

  it('names the branch, the site and the override in its refusal', () => {
    const decision = branchDecision(NONE, offMain, SITE);
    const message = decision.kind === 'refuse' ? decision.message : '';
    expect(message).toContain('"some-feature", not main');
    expect(message).toContain(SITE);
    expect(message).toContain('pnpm deploy:site --any-branch');
  });

  it('lets main through, and a folder that is no checkout', () => {
    expect(branchDecision(NONE, () => 'main', SITE)).toEqual({ kind: 'pass' });
    expect(branchDecision(NONE, () => undefined, SITE)).toEqual({ kind: 'pass' });
  });

  it('ships a command that supplies no argv of its own', () => {
    // ⚠️ **The remedy `docs/log/2026-08-20-gate-register.md` named for this row and did not
    // build.** Every case here spawns `scripts/deploy.ts` directly, so the argv
    // the *shipped* command supplies is outside the gate's reach: baking
    // `--any-branch` into `package.json` leaves the whole suite green while
    // every deploy overrides the guard, and the script's own written property —
    // that the override "reads in shell history as what it is" — is false while
    // nothing is red.
    //
    // Built while landing G39 (`metrics-freshness`), which inherits the hole
    // exactly: `--check-only` baked in here would downgrade that refusal to a
    // warning with its gate still green. One assertion, in the row whose remedy
    // it is, rather than a copy in each.
    const scripts = (
      JSON.parse(readRepoFile('package.json')) as { scripts: Record<string, string> }
    ).scripts;

    expect(
      scripts['deploy:site'],
      'deploy:site must pass no arguments of its own — a flag baked in here is an ' +
        'override that appears in nobody shell history and reddens nothing',
    ).toBe('tsx scripts/deploy.ts');
  });

  it('does not take --stop-after-record as an override, and says the override publishes nothing beside it', () => {
    // The stop's line is evidence only because the guard runs before it. A
    // stop that also cleared the guard would print its line from any branch,
    // and every assertion reading that line would pass for the wrong reason.
    expect(branchDecision({ ...NONE, stopAfterRecord: true }, offMain, SITE).kind).toBe('refuse');
    // A control must not lie (docs/shelf-inspectors.md).
    expect(
      branchDecision({ ...NONE, anyBranch: true, stopAfterRecord: true }, offMain, SITE),
    ).toEqual({
      kind: 'override',
      line: '--any-branch: past the branch guard; --stop-after-record ends this run before it publishes',
    });
  });

  it('runs the real checkout to step 0b on any branch, and stops there by design', () => {
    // ⚠️ **The pull-request twin of the test below, and the reason it exists
    // (#321).** That one's assertion executes only on `main`, and a pull
    // request is never on `main` — so it went red twice on the push run after
    // a merge, by two unrelated mechanisms, with every pull request green. This
    // runs the same checkout, with no planted record and no `GIT_DIR`, down
    // the same path, on every pull request: the state behind the first
    // incident (a checkout with no imported record) and the cold spawn behind
    // the second.
    //
    // ⚠️ **What it does not prove.** `--any-branch` returns before git is read,
    // so this never runs `branch === 'main'` against the real checkout. The
    // scratch repositories above prove that decision; the test below remains
    // the only evidence of it on the real one, which is why it stays.
    const { status, output } = deploy({ args: ['--any-branch', '--stop-after-record'] });

    expect(output, 'the run must reach the step-0b line').toContain(PAST_THE_STEP);
    expect(output, 'and end at the designed stop').toContain(STOPPED_ON_PURPOSE);
    expect(output, 'before the vault check, which lies past it').not.toContain(PAST_THE_GUARD);
    expect(status, 'a stop that was asked for is not a failure').toBe(0);
    // A control must not lie (docs/shelf-inspectors.md): the override's usual
    // line claims a publish, and this run publishes nothing.
    expect(output).not.toContain('publishing a branch other than main');
    // The same cold spawn as the test below, so the same budget: the file's
    // `SPAWN_BUDGET_MS`, for the reasons given there and below. Give one of the
    // two its own number and the twin stops being a twin.
  });

  it('reads the checkout it is actually in, not a fixture', () => {
    // Every test above redirects git at a scratch repository, which is what
    // makes both directions testable at all. This one does not, so it is the
    // only evidence that the guard is wired to the real thing. It asserts
    // whichever answer is correct here rather than skipping when inconvenient.
    const branch = currentBranch();
    // The stop ends the run at the line below by design rather than by the
    // accident this test used to lean on (#321). It clears nothing: off `main`
    // the guard still refuses before it, which is what the `else` asserts.
    const { output } = deploy({ args: ['--stop-after-record'] });

    // ⚠️ **Not `PAST_THE_GUARD`, and the difference is the whole bug this
    // line was written for.** The vault refusal sits past G39's freshness
    // check, which reads the commit a sync imported, and **no
    // `actions/checkout` has one** — so on a CI checkout of `main` the run
    // refuses on the record and never reaches the vault at all. The scratch
    // repositories above can plant that; this one is the real
    // checkout by definition and cannot. So the sentinel moves *upstream* of
    // every environment-dependent check to the one line that is printed
    // unconditionally at step 0b — which `fail()` never returning makes
    // proof that the guard let this run through, the only thing this row
    // claims.
    //
    // It was invisible until it was red on `main` and nowhere else: CI on
    // `pull_request` is never on `main`, so no pull request can run this
    // branch of it. The old sentinel also held only while the owner's last
    // sync was fresh, and would have failed on their machine after four
    // quiet days. **The test above is this branch's pull-request twin** — the
    // same checkout and the same path, through `--any-branch` — and the one
    // thing it cannot carry is the `main` decision itself, which stays here.
    if (branch === 'main') {
      expect(output, 'on main, the guard must let the run reach step 0b').toContain(PAST_THE_STEP);
      expect(output, 'the branch guard must not be what stopped it').not.toContain('not main');
    } else expect(output).toContain(branch);
    // ⚠️ **The timeout is headroom, not an estimate.** Off `main` the run stops at the branch guard and is cheap. On
    // `main` it is the most expensive spawn in the file — a cold `tsx` start
    // that runs past the guard to step 0b — and it is reached **only on the
    // push run after a merge**. At Vitest's default 5000ms it reddened `main`
    // once on `27248ab` and went green re-run unchanged (#270). The twin above
    // makes the same spawn on every pull request and carries the same budget,
    // so a cost that grows is now red before a merge rather than after one.
    //
    // ⚠️ **#270 blamed the trend record growing from 8 series to 20, and on CI
    // that cannot be the cost.** A CI checkout has no imported record — so it prints `no record yet` and
    // renders no series at all. What the budget covers is the spawn itself on
    // a loaded runner.
    //
    // This test had 30s of its own, set against the whole file's worst observed
    // CI run: eight tests in 8951ms on node 22, 6714ms on node 24. Run beside
    // other sessions' test suites on a machine that was paging, it took 31s and failed
    // (#437). It now takes the file's `SPAWN_BUDGET_MS`, 120s. Trimming it back
    // towards the default re-arms a flake that only ever fires between merges.
    //
    // **`--stop-after-record` is what keeps it under that number.** Until
    // #321 the run ended just after step 0b only because an `actions/checkout`
    // has no imported record, so G39 (`metrics-freshness`) refused — an absence,
    // not a stop anybody built. The stop sits before G39's verdict, so where this
    // run ends no longer depends on it.
  });
});
