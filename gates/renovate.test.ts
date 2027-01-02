/**
 * G78 — Renovate's workflow and settings are the ones the trial was approved
 * with (STACKS-92).
 *
 * Renovate runs here with a token that can push to unprotected branches and
 * open pull requests. What makes that acceptable is a short list of limits in
 * two files, and each of them can be undone by one line nobody asks about.
 *
 * **The workflow is compared whole.** Comments go, the image pin is read for its
 * shape, and everything left must be one exact text. A list of refused settings
 * would pass the first one nobody thought of.
 *
 * **The settings are applied, not read.** A later package rule beats an earlier
 * one, so "gsap has a rule that holds it" says nothing about gsap. `settle`
 * applies the rules in order, as Renovate does, to every dependency this
 * repository has, and the claims are made about the outcome.
 *
 * ⚠️ **It cannot see Renovate.** `settle` knows the four matchers used here and
 * refuses a rule with any other key. That Renovate honours its settings was seen
 * in a lookup run and is checked again in the dry run. Nor does it see GitHub's
 * own settings, or whether a pin is seven days old: that is the mover's to check.
 *
 * See docs/gates.md, row G78 (renovate), and ADR-0318.
 */

import { describe, expect, it } from 'vitest';
import { expectFound, readRepoFile, sectionsOf, trackedFiles } from './repo.ts';

const WORKFLOW = '.github/workflows/renovate.yml';
const SETTINGS = '.github/renovate.json';
const DEPENDABOT = '.github/dependabot.yml';

// ---------------------------------------------------------------- the workflow

const IMAGE = /ghcr\.io\/renovatebot\/renovate:\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/;

/** The workflow with its comments gone and a well-formed image pin named. */
function shapeOf(source: string): string[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const command = lines.findIndex((line) => /^\s*run:/.test(line));
  return lines
    .filter((line, at) => {
      // Under `run:` a `#` line is part of the command, not a comment.
      const inCommand = command >= 0 && at > command;
      return line.trim() !== '' && (inCommand || !line.trim().startsWith('#'));
    })
    .map((line) => line.replace(IMAGE, '<pinned image>'));
}

const ENV = ['LOG_LEVEL: debug', 'RENOVATE_DRY_RUN: full', "RENOVATE_ONBOARDING: 'false'"].concat([
  'RENOVATE_PLATFORM: github',
  'RENOVATE_REPOSITORIES: ${{ github.repository }}',
  'RENOVATE_TOKEN: ${{ github.token }}',
]);

/** The one shape allowed, in dry run or live. */
function approved(dryRun: boolean): string[] {
  const env = ENV.filter((entry) => dryRun || !entry.startsWith('RENOVATE_DRY_RUN'));
  return [
    'name: renovate',
    'on:',
    '  schedule:',
    "    - cron: '23 11 * * *'",
    '  push:',
    '    branches: [main]',
    '    paths:',
    '      - pnpm-lock.yaml',
    '      - .github/renovate.json',
    '  workflow_dispatch:',
    'permissions: {}',
    'concurrency:',
    '  group: renovate',
    '  cancel-in-progress: false',
    'jobs:',
    '  renovate:',
    '    name: renovate',
    "    if: github.ref == 'refs/heads/main'",
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 30',
    '    permissions:',
    '      contents: write',
    '      pull-requests: write',
    '      issues: write',
    '      checks: read',
    '      statuses: read',
    '    steps:',
    '      - name: renovate',
    '        env:',
    ...env.map((entry) => `          ${entry}`),
    '        run: >-',
    '          docker run --rm',
    ...env.map((entry) => `          --env ${entry.slice(0, entry.indexOf(':'))}`),
    '          <pinned image>',
  ];
}

const isDryRun = (workflow: string): boolean => /^ {10}RENOVATE_DRY_RUN: full$/m.test(workflow);

/** How many npm version updates Dependabot may open, or undefined when unsaid. */
function dependabotLimit(source: string): number | undefined {
  const npm = sectionsOf(source, /^ {2}- package-ecosystem: (\S+)$/gm).find(
    ({ captures }) => captures[0] === 'npm',
  );
  const limit = /^ {4}open-pull-requests-limit: (\d+)$/m.exec(npm?.body ?? '')?.[1];
  return limit === undefined ? undefined : Number(limit);
}

/** Who opens ordinary npm updates: it must be exactly one of the two. */
function updaters(workflow: string, dependabot: string): string[] {
  return [
    ...(isDryRun(workflow) ? [] : ['Renovate']),
    ...(dependabotLimit(dependabot) === 0 ? [] : ['Dependabot']),
  ];
}

describe('G78 — the workflow is the approved one (C3, C4)', () => {
  const source = readRepoFile(WORKFLOW);

  it('has the approved triggers, permissions, step and settings, and nothing else', () => {
    expect(
      shapeOf(source),
      `${WORKFLOW} is not the shape approved on STACKS-92. Its token can write to this ` +
        'repository while an outside program holds it, so a change here is a change to ' +
        "docs/threat-model.md and needs the owner's word first",
    ).toEqual(approved(isDryRun(source)));
  });

  it.each([
    ['a trigger', '  workflow_dispatch:', '  workflow_dispatch:\n  pull_request_target:'],
    ['a permission', '      checks: read', '      checks: write'],
    ['a checkout', '    steps:', '    steps:\n      - uses: actions/checkout@v7'],
    ['a secret', '${{ github.token }}', '${{ secrets.RENOVATE_TOKEN }}'],
    ['a token on the command line', '--env RENOVATE_TOKEN', '--env RENOVATE_TOKEN=x'],
    ['a Docker socket', 'run --rm', 'run --rm -v /var/run/docker.sock:/var/run/docker.sock'],
    ['scripts allowed', '--env LOG_LEVEL', '--env LOG_LEVEL --env RENOVATE_ALLOW_SCRIPTS=true'],
    ['a comment inside the command', '--env LOG_LEVEL', '# --env LOG_LEVEL'],
    ['an image with no digest', /@sha256:[0-9a-f]{64}/, ''],
    ['an image with a moving tag', /renovate:\d+\.\d+\.\d+@/, 'renovate:45@'],
    ['another branch', "    if: github.ref == 'refs/heads/main'\n", ''],
  ])('refuses %s', (_what, from, to) => {
    const planted = source.replace(from, () => to);

    expect(planted).not.toBe(source);
    expect(shapeOf(planted)).not.toEqual(approved(isDryRun(planted)));
  });
});

/** The ways a workflow can hand its token the right to open a pull request. */
function opensPullRequests(source: string): boolean {
  return (
    /pull-requests["']?\s*:\s*["']?write|write-all/.test(source) ||
    // With no top-level key the token gets the repository's default, which a
    // setting outside the tree decides.
    !/^permissions:/m.test(source)
  );
}

describe('G78 — no other workflow can write pull requests (C3)', () => {
  it('finds one workflow that can', () => {
    const workflows = trackedFiles().filter((path) =>
      /^\.github\/workflows\/.*\.ya?ml$/.test(path),
    );
    expectFound(workflows, 'workflows', 4);

    expect(
      workflows.filter((path) => opensPullRequests(readRepoFile(path))),
      'a second workflow can open pull requests, and G55 (`pr-conventions`) skips the body ' +
        'check for `github-actions[bot]` whichever workflow it is',
    ).toEqual([WORKFLOW]);
  });

  it.each([
    ['the permission', 'permissions:\n  pull-requests: write\n', true],
    ['every permission', 'permissions: write-all\n', true],
    ['no permissions key', 'jobs:\n', true],
    ['a read-only token', 'permissions:\n  contents: read\n', false],
  ])('reads %s', (_what, source, opens) => {
    expect(opensPullRequests(source)).toBe(opens);
  });
});

describe('G78 — one bot opens ordinary npm updates (C1)', () => {
  const workflow = readRepoFile(WORKFLOW);
  const dependabot = readRepoFile(DEPENDABOT);

  it('is either Renovate or Dependabot, never both and never neither', () => {
    expect(
      updaters(workflow, dependabot),
      `${WORKFLOW}'s dry run and the npm \`open-pull-requests-limit: 0\` in ${DEPENDABOT} ` +
        'are one switch: move both in one commit',
    ).toHaveLength(1);
  });

  it('reads both halves of the switch', () => {
    const live = workflow.replaceAll(/^.*RENOVATE_DRY_RUN.*\n/gm, '');
    const quiet = dependabot.replaceAll(
      /open-pull-requests-limit: \d+/g,
      'open-pull-requests-limit: 0',
    );
    const dry = live.replace(
      /^( {10})LOG_LEVEL: debug$/m,
      '$1LOG_LEVEL: debug\n$1RENOVATE_DRY_RUN: full',
    );
    const loud = quiet.replace('open-pull-requests-limit: 0', 'open-pull-requests-limit: 3');

    expect(updaters(live, loud)).toEqual(['Renovate', 'Dependabot']);
    expect(updaters(live, quiet)).toEqual(['Renovate']);
    expect(updaters(dry, loud)).toEqual(['Dependabot']);
    expect(updaters(dry, quiet)).toEqual([]);
    expect(shapeOf(live)).toEqual(approved(false));
  });
});

// ---------------------------------------------------------------- the settings

type UpdateType = 'patch' | 'minor' | 'major';
const UPDATE_TYPES: readonly UpdateType[] = ['patch', 'minor', 'major'];

interface Rule {
  readonly description?: string;
  readonly matchDepTypes?: readonly string[];
  readonly matchDepNames?: readonly string[];
  readonly matchPackageNames?: readonly string[];
  readonly matchUpdateTypes?: readonly string[];
  readonly enabled?: boolean;
  readonly groupName?: string | null;
  readonly prPriority?: number;
  readonly prBodyNotes?: readonly string[];
  readonly dependencyDashboardApproval?: boolean;
  readonly dependencyDashboardCategory?: string;
}

interface Settings extends Record<string, unknown> {
  readonly description: readonly string[];
  readonly constraints: { readonly node: string };
  readonly dependencyDashboard: { readonly enabled: boolean; readonly header: string };
  readonly prBodyNotes: readonly string[];
  readonly packageRules: readonly Rule[];
}

const settings = JSON.parse(readRepoFile(SETTINGS)) as Settings;

interface Update {
  /** The package, `cross-spawn`. */
  readonly name: string;
  /** What the file calls it, which for an override carries its scope: `cross-spawn@7`. */
  readonly depName: string;
  readonly depType: string;
  readonly type: UpdateType;
}

/** One `matchPackageNames` list: an exact name, a trailing `*`, or a `!` exception. */
function named(patterns: readonly string[], name: string): boolean {
  const hit = (pattern: string): boolean =>
    pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : name === pattern;
  return (
    patterns.some((pattern) => !pattern.startsWith('!') && hit(pattern)) &&
    !patterns.some((pattern) => pattern.startsWith('!') && hit(pattern.slice(1)))
  );
}

/** What the rules, applied in order, decide for one update. Notes add up; the rest is replaced. */
function settle(rules: readonly Rule[], update: Update): Rule {
  return rules
    .filter(
      (rule) =>
        (rule.matchDepTypes?.includes(update.depType) ?? true) &&
        (rule.matchDepNames?.includes(update.depName) ?? true) &&
        (rule.matchUpdateTypes?.includes(update.type) ?? true) &&
        (rule.matchPackageNames === undefined || named(rule.matchPackageNames, update.name)),
    )
    .reduce<Rule>(
      (settled, rule) => ({
        ...settled,
        ...rule,
        prBodyNotes: [...(settled.prBodyNotes ?? []), ...(rule.prBodyNotes ?? [])],
      }),
      {},
    );
}

const OVERRIDE = 'pnpm-workspace.overrides';
const dependency = (name: string, type: UpdateType, depType = 'devDependencies'): Update => ({
  name: name.replace(/(?<=.)@\d+$/, ''),
  depName: name,
  depType,
  type,
});

/** Everything this repository lets Renovate move, as it is today. */
function dependencies(): { readonly name: string; readonly depType: string }[] {
  const manifests = trackedFiles().filter((path) =>
    /^(?:packages\/[^/]+\/)?package\.json$/.test(path),
  );
  const direct = manifests.flatMap((path) => {
    const manifest = JSON.parse(readRepoFile(path)) as Record<string, Record<string, string>>;
    return ['dependencies', 'devDependencies'].flatMap((depType) =>
      Object.entries(manifest[depType] ?? {})
        .filter(([, range]) => !range.startsWith('workspace:'))
        .map(([name]) => ({ name, depType })),
    );
  });
  const block =
    /^overrides:\n((?: {2}.*\n)+)/m.exec(readRepoFile('pnpm-workspace.yaml'))?.[1] ?? '';
  const overrides = [...block.matchAll(/^ {2}'?([^':]+)'?: /gm)].map((match) => ({
    name: match[1] ?? '',
    depType: OVERRIDE,
  }));

  expectFound(direct, 'direct dependencies', 30);
  expectFound(overrides, 'overrides', 5);
  return [...direct, ...overrides, { name: 'pnpm', depType: 'packageManager' }];
}

const GROUPS = ['dev-tooling', 'overrides', 'other-packages', 'with-a-check'];

/** A category that says the harm, the check, and when the hold ends, each in words. */
const REASONED =
  /^.+\n\n- \*\*Harm:\*\* \S.+\n- \*\*Check:\*\* \S.+\n- \*\*The hold ends when\*\* \S.+$/;

/** What is wrong with the outcome for one update, whoever asks. */
function outcomeFault(rules: readonly Rule[], update: Update): string | undefined {
  const { enabled, groupName, dependencyDashboardApproval, dependencyDashboardCategory } = settle(
    rules,
    update,
  );
  if (enabled === false) return undefined;
  if (dependencyDashboardApproval === true) {
    return REASONED.test(dependencyDashboardCategory ?? '')
      ? undefined
      : 'is held without its harm, check and end';
  }
  if (update.type === 'major') return 'is a major that opens by itself';
  return GROUPS.includes(groupName ?? '') ? undefined : `is in no group (${String(groupName)})`;
}

/** S7's held table: every one needs a tick. */
const HELD: readonly (readonly [string, readonly UpdateType[], string?])[] = [
  ['three', ['minor', 'major']],
  ['@types/three', ['minor', 'major']],
  ['micromark', UPDATE_TYPES],
  ['micromark-extension-gfm-table', UPDATE_TYPES],
  ['micromark-util-types', UPDATE_TYPES],
  ['gsap', UPDATE_TYPES],
  ['tweakpane', UPDATE_TYPES],
  ['@tweakpane/plugin-essentials', UPDATE_TYPES],
  ['typescript', ['major']],
  ['oxlint', ['major']],
  ['oxlint-tsgolint', ['major']],
  ['@stryker-mutator/core', ['major']],
  ['@stryker-mutator/vitest-runner', ['major']],
  ['vitest', ['major']],
  ['@vitest/coverage-v8', ['major']],
  ['fast-uri', ['major'], OVERRIDE],
  ['astro', ['major']],
];

/** S6's groups, and where S7 puts what has a check. */
const GROUPED: readonly (readonly [string, string, string?])[] = [
  ...['typescript', 'oxlint', 'oxlint-tsgolint', 'vitest', '@vitest/coverage-v8', 'tsx'].map(
    (name) => [name, 'dev-tooling'] as const,
  ),
  ['@types/node', 'dev-tooling'],
  ...['sharp', 'cf', '@plausible-analytics/tracker', '@astrojs/ts-content-mapper', 'jscpd'].map(
    (name) => [name, 'with-a-check'] as const,
  ),
  ['pnpm', 'with-a-check', 'packageManager'],
  ['qs', 'overrides', OVERRIDE],
  ['undici@8', 'overrides', OVERRIDE],
  ['astro', 'other-packages'],
];

/** S7's note table, by a phrase only that package's note carries. */
const NOTED: readonly (readonly [string, string, string?])[] = [
  ['sharp', 'spine colour'],
  ['cf', 'which files it reads'],
  ['pnpm', 'a too-young and a downgraded package', 'packageManager'],
  ['@plausible-analytics/tracker', 'ADR-0139'],
  ['@astrojs/ts-content-mapper', '`.env` loaded'],
  ['jscpd', 'pnpm duplication:report'],
  ['qs', "its override's note", OVERRIDE],
  ['typescript', 'the same compiler'],
  ['oxlint', 'the same compiler'],
  ['oxlint-tsgolint', 'the same compiler'],
];

const SWITCHED_OFF = ['cross-spawn@7', 'semver@6', 'undici@7'];

/** Everything wrong with a set of package rules. */
function ruleFaults(rules: readonly Rule[]): string[] {
  const settled = (name: string, type: UpdateType, depType?: string): Rule =>
    settle(rules, dependency(name, type, depType));
  const everything = dependencies();

  return [
    ...everything.flatMap(({ name, depType }) =>
      UPDATE_TYPES.flatMap((type) => {
        const fault = outcomeFault(rules, dependency(name, type, depType));
        return fault === undefined ? [] : [`${name} (${type}) ${fault}`];
      }),
    ),
    ...HELD.flatMap(([name, types, depType]) =>
      types
        .filter((type) => settled(name, type, depType).dependencyDashboardApproval !== true)
        .map((type) => `${name} (${type}) is not held`),
    ),
    ...GROUPED.flatMap(([name, group, depType]) =>
      settled(name, 'minor', depType).groupName === group ? [] : [`${name} is not in ${group}`],
    ),
    ...NOTED.flatMap(([name, phrase, depType]) =>
      settled(name, 'minor', depType).prBodyNotes?.some((note) => note.includes(phrase)) === true
        ? []
        : [`${name} does not carry its note`],
    ),
    ...everything
      .flatMap(({ name, depType }) => UPDATE_TYPES.map((type) => ({ name, type, depType })))
      .filter(({ name, type, depType }) => {
        const off = settled(name, type, depType).enabled === false;
        return off !== (type === 'major' && depType === OVERRIDE && SWITCHED_OFF.includes(name));
      })
      .map(({ name, type }) => `${name} (${type}) is switched off, or should be and is not`),
    ...(settled('sharp', 'minor').prPriority === -1 ? [] : ['with-a-check is not last']),
  ];
}

describe('G78 — the settings keep every rule (C2, C4, C5, C7)', () => {
  it('has exactly the approved settings beside its rules', () => {
    const { description, constraints, dependencyDashboard, prBodyNotes, packageRules, ...rest } =
      settings;

    // Whole, so a key nobody approved is red here: `extends` and `ignorePaths`
    // as much as `automerge`.
    expect(rest).toEqual({
      $schema: 'https://docs.renovatebot.com/renovate-schema.json',
      enabledManagers: ['npm'],
      schedule: ['* * * * 0,6'],
      timezone: 'Etc/UTC',
      minimumReleaseAge: '7 days',
      minimumReleaseAgeBehaviour: 'timestamp-required',
      internalChecksFilter: 'strict',
      prConcurrentLimit: 3,
      branchConcurrentLimit: 3,
      prHourlyLimit: 0,
      rangeStrategy: 'bump',
      rebaseWhen: 'conflicted',
      automerge: false,
      platformAutomerge: false,
      semanticCommits: 'disabled',
      commitMessagePrefix: 'ci:',
      commitMessageAction: 'bump',
      vulnerabilityAlerts: { enabled: false },
      statusCheckNames: {
        artifactError: null,
        configValidation: null,
        mergeConfidence: null,
        minimumReleaseAge: null,
      },
    });
    expect(Object.keys(constraints)).toEqual(['node']);
    expect(Object.keys(dependencyDashboard)).toEqual(['enabled', 'header']);
    expect(dependencyDashboard.enabled).toBe(true);
    expect(dependencyDashboard.header).toContain('An agent ticks a box only on the word of');
    expect(prBodyNotes.join()).toContain('install script first');
    expectFound(description, 'reasons', 5);
    expectFound(packageRules, 'package rules', 10);
  });

  it('pins Node and pnpm to one exact version each', () => {
    const { packageManager } = JSON.parse(readRepoFile('package.json')) as {
      packageManager: string;
    };
    expect(settings.constraints.node).toMatch(/^\d+\.\d+\.\d+$/);
    expect(packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+(?:\+sha\d+\.[0-9a-f]+)?$/);
  });

  it('gives every rule a reason, and only keys this gate understands', () => {
    const known = new Set([
      'description',
      'matchDepTypes',
      'matchDepNames',
      'matchPackageNames',
      'matchUpdateTypes',
      'enabled',
      'groupName',
      'prPriority',
      'prBodyNotes',
      'dependencyDashboardApproval',
      'dependencyDashboardCategory',
    ]);

    expect(
      settings.packageRules.flatMap((rule) => Object.keys(rule).filter((key) => !known.has(key))),
      'a package rule carries a key this gate does not apply, so its outcome is not checked',
    ).toEqual([]);
    expect(
      settings.packageRules
        .flatMap((rule) => rule.matchPackageNames ?? [])
        .filter((pattern) => pattern.startsWith('/') || /\*./.test(pattern)),
      'this gate reads an exact name, a trailing `*` and a leading `!`',
    ).toEqual([]);
    expect(settings.packageRules.filter((rule) => (rule.description ?? '') === '')).toEqual([]);
  });
});

describe('G78 — what is held, grouped and noted (C6)', () => {
  const rules = settings.packageRules;
  const without = (gone: (rule: Rule) => boolean): Rule[] => rules.filter((rule) => !gone(rule));

  it('settles every dependency here as approved', () => {
    expect(ruleFaults(rules)).toEqual([]);
  });

  it.each<[string, readonly Rule[], string]>([
    [
      'a later rule that lifts a hold',
      [...rules, { matchPackageNames: ['gsap'], dependencyDashboardApproval: false }],
      'gsap (minor) is not held',
    ],
    [
      'the majors rule gone',
      without((rule) => rule.dependencyDashboardCategory?.startsWith('Other majors') ?? false),
      'astro (major) is not held',
    ],
    [
      'a hold that stopped saying its harm',
      rules.map((rule) =>
        rule.groupName === 'three' ? { ...rule, dependencyDashboardCategory: 'three.js' } : rule,
      ),
      'three (minor) is held without its harm, check and end',
    ],
    [
      'a note gone',
      without((rule) => rule.prBodyNotes?.[0]?.startsWith('**cf:**') ?? false),
      'cf does not carry its note',
    ],
    [
      'the compiler split from the linter',
      [...rules, { matchPackageNames: ['oxlint-tsgolint'], groupName: 'other-packages' }],
      'oxlint-tsgolint is not in dev-tooling',
    ],
    [
      'a package switched off',
      [...rules, { matchPackageNames: ['astro'], enabled: false }],
      'astro (patch) is switched off, or should be and is not',
    ],
    [
      'an undone security floor',
      without((rule) => rule.matchDepNames !== undefined),
      'undici@7 (major) is switched off, or should be and is not',
    ],
  ])('refuses %s', (_what, planted, fault) => {
    expect(ruleFaults(planted)).toContain(fault);
  });
});
