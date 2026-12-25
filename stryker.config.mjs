import { readFileSync } from 'node:fs';

/**
 * Stryker, configured for this stack. See ADR-0053.
 *
 * Nothing here is gated and nothing here goes red, **for the mutation run**.
 * This is the measurement instrument the rest of the mutation rollout
 * consumes; `pnpm mutation:score` turns one run into a number per declared
 * scope. ⚠️ **Its dry run is a merge check**: the `mutation-dry-run` job in
 * `.github/workflows/gates.yml` runs `stryker run --dryRunOnly` on this config
 * on every pull request (G70, docs/commands.md), so a change here that breaks
 * the suite inside the sandbox turns `gates` red.
 *
 * The ten scopes and their exclusions live in `stryker.scopes.json`, because
 * a flat `mutate` array cannot say which of ten populations a glob belongs to
 * and every exclusion owes a named mechanism (or, for one dated case, the exception of ADR-0134). `mutate` is derived from it below.
 */

// The shape is documented once, in `scripts/mutation-scopes.ts`'s `Scope` and
// `Exclusion` interfaces — restating it here would be a second copy nothing
// holds to the first. This file is `.mjs` because Stryker's config loader cannot
// read a `.ts` one, so the two halves cannot share a type; only one of them gets
// to be the definition.
const { scopes } = JSON.parse(
  readFileSync(new URL('./stryker.scopes.json', import.meta.url), 'utf8'),
);

/**
 * The declared scopes, then every exclusion as a negation, then the test-file
 * negation last.
 *
 * ⚠️ **Specifying `mutate` REPLACES Stryker's default array, and the default is
 * what excludes `*.test.ts`.** The first successful run on this repo forgot the
 * negation and mutated the test suite: 2,665 of 5,966 mutants were mutations of
 * `*.test.ts` files, and the headline read 57.86% against a real 66.59%. The
 * summary line looked fine; it was caught by reading a per-file table.
 */
const mutate = [
  ...scopes.map((scope) => scope.glob),
  ...scopes.flatMap((scope) => scope.exclusions.map((exclusion) => `!${exclusion.path}`)),
  '!**/*.test.ts',
];

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  $schema: './node_modules/@stryker-mutator/core/schema/stryker-schema.json',
  packageManager: 'pnpm',
  testRunner: 'vitest',
  mutate,

  /**
   * ⚠️ **Off by decision now, not by impossibility.** This said the checker was
   * *"dead here and cannot be revived"*, which was a fact about
   * `typescript@7.0.2`; on `6.0.3` it starts and works — see
   * [ADR-0066](docs/adr/0066-typescript-6-until-7-1.md).
   *
   * **It stays `[]` until the `typescript` version is a hashed ingredient of the
   * score** — decided, with the reasoning, in
   * [ADR-0070](docs/adr/0070-the-type-checker-stays-off-until-the-compiler-is-hashed.md).
   * The short form: `configHashOf` hashes this object, so flipping `checkers`
   * would be visible, but the *compiler doing the checking* is not in this
   * object and cannot be — so a Dependabot bump of `typescript` would move every
   * scope's score with nothing saying so. That is the hole `fixtureHash` was
   * built to close for the complexity counter, and opening it here would be an
   * inconsistency rather than a trade-off.
   *
   * Turning it on is also a *scoring* change and not a configuration one: a
   * `CompileError` is neither killed nor survived — it leaves the denominator
   * entirely — so every scope's number moves, in an unmeasured direction, and
   * every calibration window behind `stryker.floors.json` restarts.
   *
   * Off costs little in the meantime: Vitest transpiles through esbuild and
   * never type-checks, so a mutant that would fail `tsc` still runs and gets a
   * real verdict. Measured across eight runs, `CompileError` 0 and
   * `RuntimeError` 0-1.
   */
  checkers: [],

  /**
   * ⚠️ **Stryker's default plugin glob loads nothing under pnpm.** Both packages
   * install and symlink correctly; the child test-runner process resolves none
   * of them and reports *"no TestRunner plugins were loaded"*. Naming the plugin
   * explicitly is the fix.
   */
  plugins: ['@stryker-mutator/vitest-runner'],

  /**
   * ⚠️ **Must name a file that does not exist.** Stryker rewrites the tsconfig it
   * is given for its sandbox, through `ts.parseConfigFileTextToJson`, and
   * TypeScript 7 has no such function: named `tsconfig.json`, every run crashes
   * before the first mutant. A name it cannot find skips the rewrite, which only
   * matters to a tsconfig that points outside the repository, and none here does
   * ([ADR-0268](docs/adr/0268-one-compiler-and-one-linter.md)). The type checker
   * would need a real file, and `checkers` stays empty.
   */
  tsconfigFile: 'tsconfig.stryker-absent.json',

  /**
   * ⚠️ **Part of the score's definition, not a tuning knob.** At Stryker's
   * default the run-to-run noise band on this suite is **0.36 points**; at 120s
   * it is **0.01** — six runs, two of them byte-identical to a third, mutant for
   * mutant. Every one of the twelve verdict flips at the default was a `static`
   * mutant forcing a full suite rerun and straddling the 15s budget.
   *
   * Changing this number changes what a score means, so a floor derived under
   * one value does not transfer to another.
   *
   * ⚠️ **Static mutants are counted, and `ignoreStatic` stays off.** A mutant is
   * static because its code runs at module scope. If static mutants were left
   * out, moving a survivor up to module scope would take it out of the score,
   * and the diff would read as an ordinary refactor.
   *
   * ⚠️ **Nothing re-checks that 120s is still enough.** It was measured on one
   * machine, on the suite of August 2026. If the suite gets much slower, more
   * mutants time out, a timeout counts as killed, and the score rises with no
   * better test. `configHash` cannot see that. If a score rises for no clear
   * reason, compare the timeout counts first.
   */
  timeoutMS: 120000,

  /**
   * The repo's own Vitest config with the specs that cannot run inside Stryker's
   * sandbox removed — see the file for which, and why each one is a property of
   * the harness rather than a choice.
   */
  vitest: { configFile: 'vitest.stryker.config.ts' },

  /**
   * `html` is not decoration. The nine-point error in the first run was invisible
   * in the summary line and obvious in the per-file table, so the artifact that
   * carries a per-file table is part of the instrument.
   */
  reporters: ['progress', 'clear-text', 'html', 'json'],
  htmlReporter: { fileName: 'artifacts/stryker/current/mutation.html' },
  jsonReporter: { fileName: 'artifacts/stryker/current/mutation.json' },
  ignorePatterns: ['artifacts', '.stryker-tmp'],
  tempDirName: '.stryker-tmp',

  /**
   * ⚠️ **This cleans after a run that *completes*, and not after one that
   * crashes** — measured: the two failed runs of 2026-08-18 each left a 3 MB
   * `.stryker-tmp/sandbox-*` behind. The directory is gitignored, so nothing
   * notices; delete it by hand.
   *
   * It cannot reach `pnpm test`, which was checked rather than assumed by
   * planting specs in a fake sandbox: `vitest.config.ts`'s includes are anchored
   * at `packages/` and `gates/`, and a leftover sits under `.stryker-tmp/`. No
   * exclude is added for it, because a guard against something measured
   * impossible is a check that can never go red.
   */
  cleanTempDir: true,
};
