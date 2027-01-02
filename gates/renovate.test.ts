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
 * ⚠️ **It cannot see Renovate.** `settle` knows the four matchers used here.
 * Renovate reads each of them as a glob or a regex, so a rule with any other key,
 * or a pattern `settle` would read differently, is red. That Renovate honours its settings was seen
 * in a lookup run and is checked again in the dry run. Nor does it see GitHub's
 * own settings, or whether a pin is seven days old: that is the mover's to check.
 *
 * S and C marks are the sections and claims of the spec on STACKS-92. See
 * docs/gates.md, row G78 (renovate), and ADR-0318.
 */

import { describe, expect, it } from 'vitest';
import { expectFound, readRepoFile, sectionsOf, trackedFiles } from './repo.ts';

const WORKFLOW = '.github/workflows/renovate.yml';
const SETTINGS = '.github/renovate.json';
const DEPENDABOT = '.github/dependabot.yml';

const IMAGE = /ghcr\.io\/renovatebot\/renovate:\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/;

/** The workflow with its comments gone and a well-formed image pin named. */
function shapeOf(source: string): string[] {
  // YAML ends a line at each of these, so a line can hide behind one in a comment.
  const lines = source.trimEnd().split(/\r\n|[\n\r\u0085\u2028\u2029]/);
  const command = lines.findIndex((line) => /^\s*run:/.test(line));
  return lines
    .filter((line, at) => {
      // Under `run:` a `#` line is part of the command, and a blank one splits it.
      const inCommand = command >= 0 && at > command;
      return inCommand || (line.trim() !== '' && !line.trim().startsWith('#'));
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

/** How many npm version updates each npm entry lets Dependabot open. Quotes count, and key order does not. */
function dependabotLimits(source: string): (number | undefined)[] {
  return sectionsOf(source, /^ {2}- /gm)
    .filter(({ body }) => /package-ecosystem: *["']?npm\b/.test(body))
    .map(({ body }) => /^ {4}open-pull-requests-limit: (\d+)(?: +#.*)?$/m.exec(body)?.[1])
    .map((limit) => (limit === undefined ? undefined : Number(limit)));
}

/** Who opens ordinary npm updates: it must be exactly one of the two. */
function updaters(workflow: string, dependabot: string): string[] {
  const limits = dependabotLimits(dependabot);
  return [
    ...(isDryRun(workflow) ? [] : ['Renovate']),
    ...(limits.length === 1 ? [] : [`${limits.length} npm entries`]),
    ...limits.filter((limit) => limit !== 0).map(() => 'Dependabot'),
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
    ['a blank line inside the command', 'docker run --rm\n', 'docker run --rm\n\n'],
    ['an image with no digest', /@sha256:[0-9a-f]{64}/, ''],
    ['an image with a moving tag', /renovate:\d+\.\d+\.\d+@/, 'renovate:45@'],
    ['a line hidden in a comment', 'permissions: {}', '# x\u2028env: y\npermissions: {}'],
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
      [['Renovate'], ['Dependabot']],
      `${WORKFLOW}'s dry run and the npm \`open-pull-requests-limit: 0\` in ${DEPENDABOT} ` +
        'are one switch: move both in one commit',
    ).toContainEqual(updaters(workflow, dependabot));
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
    expect(updaters(dry, loud.replace('ecosystem: npm', 'ecosystem: gomod'))).toEqual([
      '0 npm entries',
    ]);
    expect(updaters(live, `${quiet}\n  - directory: /x\n    package-ecosystem: 'npm'\n`)).toContain(
      '2 npm entries',
    );
    expect(updaters(live, quiet.replaceAll('limit: 0', 'limit: 0 # Renovate opens them'))).toEqual([
      'Renovate',
    ]);
    expect(shapeOf(live)).toEqual(approved(false));
  });
});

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

interface Held {
  /** One package, or a family ending in `*`, looked up in what this repository has. */
  readonly name: string;
  readonly types: readonly UpdateType[];
  /** The dashboard heading that carries this hold's own harm, check and end. */
  readonly title: string;
  /** What moves as one, or null for a pull request of its own. */
  readonly group: string | null;
}

const held = (
  names: readonly string[],
  types: readonly UpdateType[],
  title: string,
  group: string | null,
): Held[] => names.map((name) => ({ name, types, title, group }));

/** S7's held table: every one needs a tick. */
const HELD: readonly Held[] = [
  ...held(['three', '@types/three'], ['minor', 'major'], 'three.js', 'three'),
  ...held(['micromark*'], UPDATE_TYPES, 'micromark', 'micromark'),
  ...held(['gsap'], UPDATE_TYPES, 'GSAP', 'gsap'),
  ...held(['tweakpane', '@tweakpane/*'], UPDATE_TYPES, 'Tweakpane', 'tweakpane'),
  ...held(
    ['typescript', 'oxlint', 'oxlint-tsgolint'],
    ['major'],
    'TypeScript and Oxlint majors',
    'compiler-and-linter',
  ),
  ...held(['@stryker-mutator/*'], ['major'], 'Stryker majors', 'stryker'),
  ...held(['vitest', '@vitest/coverage-v8'], ['major'], 'Vitest majors', 'vitest'),
  ...held(['fast-uri'], ['major'], 'Override majors', null),
  ...held(['astro'], ['major'], 'Other majors', null),
];

/** S6's groups, and where S7 puts what has a check. */
const GROUPED: readonly (readonly [string, string])[] = [
  ...['typescript', 'oxlint', 'oxlint-tsgolint', 'vitest', '@vitest/coverage-v8', 'tsx'].map(
    (name) => [name, 'dev-tooling'] as const,
  ),
  ['@types/node', 'dev-tooling'],
  ...['sharp', 'cf', '@plausible-analytics/tracker', '@astrojs/ts-content-mapper', 'jscpd'].map(
    (name) => [name, 'with-a-check'] as const,
  ),
  ['pnpm', 'with-a-check'],
  ['qs', 'overrides'],
  ['undici@8', 'overrides'],
  ['astro', 'other-packages'],
];

/** S7's note table, by a phrase only that package's note carries. */
const NOTED: readonly (readonly [string, string])[] = [
  ['sharp', 'spine colour'],
  ['cf', 'which files it reads'],
  ['pnpm', 'a too-young and a downgraded package'],
  ['@plausible-analytics/tracker', 'ADR-0139'],
  ['@astrojs/ts-content-mapper', '`.env` loaded'],
  ['jscpd', 'pnpm duplication:report'],
  ['qs', "its override's note"],
  ['typescript', 'the same compiler'],
  ['oxlint', 'the same compiler'],
  ['oxlint-tsgolint', 'the same compiler'],
];

const SWITCHED_OFF = ['cross-spawn@7', 'semver@6', 'undici@7'];

/** The updates that open by themselves, unless something holds them. */
const OPEN_TYPES: readonly UpdateType[] = ['patch', 'minor'];

/** What is wrong with one hold: lifted, or without its own words or its group. */
function holdFaults(hold: Held, outcome: Rule, label: string): string[] {
  const { dependencyDashboardApproval, dependencyDashboardCategory = '', groupName } = outcome;
  if (dependencyDashboardApproval !== true) return [`${label} is not held`];
  return [
    ...(dependencyDashboardCategory.startsWith(`${hold.title}\n`)
      ? []
      : [`${label} is not under "${hold.title}"`]),
    ...(groupName === hold.group ? [] : [`${label} does not move with ${hold.group}`]),
  ];
}

const KNOWN_KEYS = new Set([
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

const DEP_TYPES = ['dependencies', 'devDependencies', 'engines', 'packageManager', OVERRIDE];

/** A name Renovate reads as itself. Lower case, because Renovate ignores case and `settle` does not. */
const PLAIN = /^(?:@[a-z\d][a-z\d._-]*\/)?[a-z\d][a-z\d._-]*(?:@\d+)?$/;

/** A plain name, or one trailing `*` that stays inside a scope: to Renovate `*` stops at a `/`. */
const isPackagePattern = (pattern: string): boolean =>
  PLAIN.test(pattern) ||
  (pattern.endsWith('*') &&
    (PLAIN.test(pattern.slice(0, -1)) || /^@[a-z\d][a-z\d._-]*\/\*$/.test(pattern)));

/** Every rule `settle` might read differently from Renovate, or that says no reason. */
function languageFaults(rules: readonly Rule[]): string[] {
  return rules.flatMap((rule, at) => {
    const packages = rule.matchPackageNames;
    return [
      ...Object.keys(rule).filter((key) => !KNOWN_KEYS.has(key)),
      ...(rule.matchDepTypes ?? []).filter((type) => !DEP_TYPES.includes(type)),
      ...(rule.matchUpdateTypes ?? []).filter((type) => !UPDATE_TYPES.some((t) => t === type)),
      ...(rule.matchDepNames ?? []).filter((name) => !PLAIN.test(name)),
      ...(packages ?? []).filter((name) => !isPackagePattern(name.replace(/^!/, ''))),
      // Only exceptions means "everything else" to Renovate and nothing to `settle`.
      ...(packages?.every((name) => name.startsWith('!')) === true ? ['no positive name'] : []),
      ...((rule.description ?? '') === '' ? ['no reason'] : []),
    ].map((fault) => `rule ${at}: ${fault}`);
  });
}

/** Everything wrong with a set of package rules. */
function ruleFaults(rules: readonly Rule[]): string[] {
  const settled = (name: string, type: UpdateType, depType?: string): Rule =>
    settle(rules, dependency(name, type, depType));
  const everything = dependencies();
  // Under the type each really has, so a rule for `dependencies` alone is seen.
  const each = (
    pattern: string,
    types: readonly UpdateType[],
  ): { label: string; outcome: Rule }[] =>
    everything
      .filter(({ name }) => named([pattern], name))
      .flatMap(({ name, depType }) =>
        types.map((type) => ({
          label: `${name} (${type})`,
          outcome: settled(name, type, depType),
        })),
      );

  return [
    ...everything.flatMap(({ name, depType }) =>
      UPDATE_TYPES.flatMap((type) => {
        const fault = outcomeFault(rules, dependency(name, type, depType));
        return fault === undefined ? [] : [`${name} (${type}) ${fault}`];
      }),
    ),
    ...HELD.flatMap((hold) =>
      each(hold.name, hold.types).flatMap(({ label, outcome }) => holdFaults(hold, outcome, label)),
    ),
    ...[...HELD.map(({ name }) => name), ...[...GROUPED, ...NOTED].map(([name]) => name)]
      .filter((name) => each(name, OPEN_TYPES).length === 0)
      .map((name) => `${name} is listed here, and this repository does not have it`),
    ...GROUPED.flatMap(([name, group]) =>
      each(name, OPEN_TYPES)
        .filter(({ outcome }) => outcome.groupName !== group)
        .map(({ label }) => `${label} is not in ${group}`),
    ),
    ...NOTED.flatMap(([name, phrase]) =>
      each(name, OPEN_TYPES)
        .filter(({ outcome }) => !outcome.prBodyNotes?.some((note) => note.includes(phrase)))
        .map(({ label }) => `${label} does not carry its note`),
    ),
    ...UPDATE_TYPES.filter((type) => settled('node', type, 'engines').enabled !== false).map(
      (type) => `engines (${type}) is not switched off`,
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

/** Settings files Renovate would read in place of the gated one. */
const overruling = (paths: readonly string[]): string[] =>
  paths.filter((path) => /^renovate\.json[c5]?$/.test(path));

describe('G78 — the settings keep every rule (C2, C4, C5, C7)', () => {
  it('reads the settings file Renovate reads', () => {
    expect(
      overruling(trackedFiles()),
      `Renovate takes the first settings file it finds, and looks for this one before ${SETTINGS}, ` +
        'so every rule there would stop counting',
    ).toEqual([]);
    expect(overruling(['renovate.json', 'renovate.json5', SETTINGS])).toEqual([
      'renovate.json',
      'renovate.json5',
    ]);
  });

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
    for (const words of [
      'An agent ticks a box only on the word of',
      'never "Create all pending approval PRs at once"',
      '"Pending Status Checks"',
    ]) {
      expect(dependencyDashboard.header).toContain(words);
    }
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

  it('gives every rule a reason, in a form this gate reads as Renovate does', () => {
    expect(languageFaults(settings.packageRules)).toEqual([]);
  });

  it.each<[string, Rule, string]>([
    ['a glob for a dependency name', { matchDepNames: ['*'] }, '*'],
    ['a glob for a dependency type', { matchDepTypes: ['{dependencies,x}'] }, '{dependencies,x}'],
    ['a glob for an update type', { matchUpdateTypes: ['*'] }, '*'],
    ['an update type it does not know', { matchUpdateTypes: ['bump'] }, 'bump'],
    [
      'a star that would have to cross a slash',
      { matchPackageNames: ['@tweakpane*'] },
      '@tweakpane*',
    ],
    ['a name in upper case', { matchPackageNames: ['GSAP'] }, 'GSAP'],
    ['a one-letter glob', { matchPackageNames: ['gsa?'] }, 'gsa?'],
    ['braces in a package name', { matchPackageNames: ['{gsap,three}'] }, '{gsap,three}'],
    ['only an exception', { matchPackageNames: ['!astro'] }, 'no positive name'],
    ['a key it does not apply', { matchManagers: ['npm'] } as Rule, 'matchManagers'],
  ])('refuses %s', (_what, rule, fault) => {
    expect(languageFaults([{ description: 'x', ...rule }])).toEqual([`rule 0: ${fault}`]);
  });

  it('refuses a rule with no reason', () => {
    expect(languageFaults([{ matchPackageNames: ['gsap'] }])).toEqual(['rule 0: no reason']);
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
      'cf (minor) does not carry its note',
    ],
    [
      'the compiler split from the linter',
      [...rules, { matchPackageNames: ['oxlint-tsgolint'], groupName: 'other-packages' }],
      'oxlint-tsgolint (minor) is not in dev-tooling',
    ],
    [
      'a package switched off',
      [...rules, { matchPackageNames: ['astro'], enabled: false }],
      'astro (patch) is switched off, or should be and is not',
    ],
    [
      'a hold lifted for the type a package really has',
      [
        ...rules,
        {
          matchDepTypes: ['dependencies'],
          groupName: 'other-packages',
          dependencyDashboardApproval: false,
        },
      ],
      'three (minor) is not held',
    ],
    [
      'a family that lost a member',
      rules.map((rule) =>
        rule.groupName === 'micromark' ? { ...rule, matchPackageNames: ['micromark'] } : rule,
      ),
      'micromark-extension-gfm-footnote (patch) is not held',
    ],
    [
      'a hold that fell back to the general one',
      without((rule) => rule.groupName === 'stryker'),
      '@stryker-mutator/core (major) is not under "Stryker majors"',
    ],
    [
      'a note kept for minors only',
      rules.map((rule) =>
        rule.matchPackageNames?.[0] === 'sharp' ? { ...rule, matchUpdateTypes: ['minor'] } : rule,
      ),
      'sharp (patch) does not carry its note',
    ],
    [
      'a note kept for one dependency type',
      rules.map((rule) =>
        rule.matchPackageNames?.[0] === '@plausible-analytics/tracker'
          ? { ...rule, matchDepTypes: ['devDependencies'] }
          : rule,
      ),
      '@plausible-analytics/tracker (patch) does not carry its note',
    ],
    [
      'the Node range switched back on',
      without((rule) => rule.matchDepTypes?.includes('engines') ?? false),
      'engines (minor) is not switched off',
    ],
    [
      'a check that stopped waiting its turn',
      rules.map((rule) => ({ ...rule, prPriority: 0 })),
      'with-a-check is not last',
    ],
    [
      'a forced major',
      without((rule) => rule.matchDepNames !== undefined),
      'undici@7 (major) is switched off, or should be and is not',
    ],
  ])('refuses %s', (_what, planted, fault) => {
    expect(ruleFaults(planted)).toContain(fault);
  });
});
