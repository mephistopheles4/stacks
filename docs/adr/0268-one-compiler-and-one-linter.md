# ADR-0268 — One compiler and one linter: TypeScript 7.1 and Oxlint

**Date:** 2026-12-24
**Status:** accepted.
**Issue:** STACKS-49

## Decision

- `typescript` is 7.1.2, pinned exact, and only the root manifest declares it. The verdicts of `pnpm typecheck` and of the `.astro` check move with it, so an upgrade has to arrive as a diff somebody chose.
- `pnpm lint` is Oxlint with its type-aware rules on. The rules, the tuned options and their reasons came over from the ESLint config into `.oxlintrc.json`. `eslint`, `@eslint/js`, `typescript-eslint` and `@typescript-eslint/parser` are gone from this repository's own dependencies.
- `.astro` files are checked by TypeScript itself, through the content mapper `@astrojs/ts-content-mapper`. The check sits in `packages/site`'s `build` script, before `astro build` (G50, `astro-types`). `@astrojs/check` is gone.
- Both complexity counters run Oxlint, each with a config of its own.

## Why the `.astro` check sits in the build, and comes first

After the build, a type error would still leave a `dist/` holding the bad value, and on the deploy path that folder is a candidate for upload. Checked first, a red writes no `dist/` at all.

It sits inside `pnpm build` and not in CI's `style` job, because a type verdict belongs where the build is. It needs no root script of its own, since nobody runs it by hand.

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

Both tools are pinned exact, and the rule options are read back from `oxlint --print-config` rather than copied ([ADR-0067](0067-the-counters-inputs-are-pinned-exact.md)).

## The lint verdict still moves with the compiler

[ADR-0076](0076-the-linter-is-type-aware-and-pinned.md) accepts that. The compiler in question is the one inside `oxlint-tsgolint`, not the `typescript` package. The two are at the same version and Dependabot raises them in one group. Four rules did not come over. Oxlint still calls `no-undef` and `no-useless-assignment` unfinished, and the compiler reports an undefined name anyway. `no-dupe-args` and `no-octal` are errors in strict mode without a linter.

## Stryker

`stryker.config.mjs` names a tsconfig that does not exist. Stryker rewrites the one it finds through a function that `typescript` 7 does not export, and every mutation run would stop there.

## Checked by planting

- `absoluteUrl(42, Astro.site)` in the frontmatter of `packages/site/src/pages/index.astro`: the site's `build` script exits 2 on `index.astro(16,29): error TS2345` and writes no `dist/`.
- An unawaited promise in a `.ts` file under `scripts/lib`: `pnpm lint` exits 1 on `typescript(no-floating-promises)`.

## What it costs

- The mapper is at 0.2, and Oxlint's JS plugins are in alpha. An upgrade of either may break the build or the cognitive count, and G50, the inventories and the counters' refusals are what would say so.
- TypeScript 7 has no in-process parser on its main entry. `gates/test-hygiene.test.ts` parses through `typescript/sync`, which starts a TypeScript process of its own.

## How this was decided

- **2026-12-24**: the repository had stayed on TypeScript 6.0.3 since August 2026 because ESLint, and with it the complexity counter, could not install beside TypeScript 7. The condition for leaving was a 7.1 release, and it shipped.
- **2026-12-28**: the reasons for the exact pin and for the place of the `.astro` check moved here from the deleted ADR-0066 and ADR-0077 (STACKS-67).
