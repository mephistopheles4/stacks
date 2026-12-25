# ADR-0268 — One compiler and one linter: TypeScript 7.1 and Oxlint

**Date:** 2026-12-24
**Status:** accepted. Supersedes [ADR-0066](0066-typescript-6-until-7-1.md) and [ADR-0077](0077-astro-check-is-the-checker-for-astro-files.md); updates [ADR-0067](0067-the-counters-inputs-are-pinned-exact.md) and [ADR-0076](0076-the-linter-is-type-aware-and-pinned.md).
**Issue:** STACKS-49

## Decision

- `typescript` is 7.1.2, pinned exact. TypeScript 7.1 is the version ADR-0066 named as its condition for leaving 6.0.3.
- `pnpm lint` is Oxlint with its type-aware rules on. The rules, the tuned options and their reasons came over from the ESLint config into `.oxlintrc.json`. `eslint`, `@eslint/js`, `typescript-eslint` and `@typescript-eslint/parser` are gone from this repository's own dependencies.
- `.astro` files are checked by TypeScript itself, through the content mapper `@astrojs/ts-content-mapper`. `@astrojs/check` is gone.
- Both complexity counters run Oxlint, each with a config of its own.

## TypeScript runs a package's code during the check

A content mapper is a program that TypeScript starts and asks to turn an `.astro` file into something it can read. TypeScript starts one only under `--runExternalCode`, and `packages/site`'s `build` script passes that flag. `pnpm build`, `pnpm gate:public` and `pnpm deploy:site` all run that script, so on a contributor's machine and in CI the mapper's code runs with the reach of whoever ran it: their files, their environment, their network. In a deploy, that environment holds what `.env` holds.

`astro check` was a package's code too, and so are Astro and Vite in the same script, so the build gives no new kind of reach. What is new is that `tsc`, which only ever read files, now starts a program that a config file names. What limits it:

- The mapper is pinned to one exact version, and the install rules every package meets apply to it: seven days old, no trust downgrade, an integrity hash in the lockfile. The mapper hands the conversion to `@astrojs/astro2tsx`, and only the lockfile holds that version.
- One file names it, `packages/site/tsconfig.astro.json`, and one script passes the flag. `pnpm typecheck` and `pnpm lint` do neither. Oxlint refuses a config with a mapper in it, which is why the mapper is not in `tsconfig.json`.

## The counters

The counts did not move. On one tree, before and after: 11,112 functions holding 20,064 cyclomatic branches, and 2,272 functions holding 7,397 cognitive points. The totals of nine of the ten declared scopes match too. The tenth, `scripts`, holds the counter's own source, which this change rewrote; its old files count the same under both.

Oxlint's report says less than ESLint's API did, so `scripts/lib/oxlint-report.ts` puts back what the counters refuse:

- **A file nobody counted.** Oxlint drops an ignored file in silence. The number of files it says it read has to equal the number asked for.
- **A file that does not parse** is a refusal and never a zero.
- **A function hidden by a disable comment.** Oxlint leaves the finding out. A file holding a directive is read a second time from a copy with the directive broken, and a finding only the copy has is a refusal.

Oxlint also scores a signature with no body, which ESLint never counted. `complexity.ts` drops those.

`eslint-plugin-sonarjs` stays, for the cognitive count alone, because Oxlint has no such rule. It brings ESLint and TypeScript 6 into the lockfile as its own dependencies, where nothing else uses them. It runs through Oxlint's JS plugin support, which is in alpha.

ADR-0067's rule stands: exact pins, and options read back from the tool rather than copied. The inputs are now `oxlint` and `eslint-plugin-sonarjs`, and the options come from `oxlint --print-config`.

## The lint verdict still moves with the compiler

ADR-0076 accepted that, and it holds here with one change: the compiler is the one inside `oxlint-tsgolint`, not the `typescript` package. The two are at the same version and Dependabot raises them in one group. Four rules did not come over. Oxlint still calls `no-undef` and `no-useless-assignment` unfinished, and the compiler reports an undefined name anyway. `no-dupe-args` and `no-octal` are errors in strict mode without a linter.

## Stryker

`stryker.config.mjs` names a tsconfig that does not exist. Stryker rewrites the one it finds through a function that `typescript` 7 does not export, and every mutation run would stop there. This is the workaround ADR-0066 took out, back for the same reason.

## Checked by planting

- `absoluteUrl(42, Astro.site)` in the frontmatter of `packages/site/src/pages/index.astro`: the site's `build` script exits 2 on `index.astro(16,29): error TS2345` and writes no `dist/`.
- An unawaited promise in a `.ts` file under `scripts/lib`: `pnpm lint` exits 1 on `typescript(no-floating-promises)`.

## What it costs

- The mapper is at 0.2, and Oxlint's JS plugins are in alpha. An upgrade of either may break the build or the cognitive count, and G50, the inventories and the counters' refusals are what would say so.
- TypeScript 7 has no in-process parser on its main entry. `gates/test-hygiene.test.ts` parses through `typescript/sync`, which starts a TypeScript process of its own.
