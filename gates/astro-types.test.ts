/**
 * G50 — TypeScript reads the `.astro` files inside `pnpm build`, so their
 * frontmatter is typechecked by something.
 *
 * ## The gap this closes
 *
 * G7 (`astro-no-logic`) reads the `<script>` blocks of an `.astro` file as
 * text. `pnpm typecheck` does not read `.astro` files at all, and the reason is the
 * root tsconfig's **include** list, which names only `.ts` sources. ⚠️ **Not
 * its `**\/.astro` exclusion, which is a different thing entirely**: that is a
 * full-path glob whose last segment must be exactly `.astro`, so it excludes
 * the *generated types directory* `packages/site/.astro/` and never matches a
 * file called `index.astro`. Said precisely because the sibling comment in
 * `packages/site/tsconfig.json` turns on the same distinction. So the
 * **frontmatter** —
 * the fenced block at the top of every page, which is real TypeScript that
 * really runs at build time — was read by no gate and typechecked by nothing.
 *
 * Measured, not supposed. `absoluteUrl(42, Astro.site)` planted in
 * `packages/site/src/pages/index.astro` passed `pnpm typecheck`, passed G7 five
 * of five, passed `pnpm build`, and shipped `<meta property="og:image"
 * content="42">` **and** `<meta name="twitter:image" content="42">` into
 * `dist/index.html`. A broken share card through every gate this repository
 * has. See docs/log/2026-08-23-the-terrain-for-astro-check.md.
 *
 * ## What this file asserts, and what runs the actual check
 *
 * ⚠️ **The gate is TypeScript; this file is the pin that keeps it wired.**
 * `packages/site/tsconfig.astro.json` names `@astrojs/ts-content-mapper`, which
 * turns an `.astro` file into something TypeScript can read, and the package's
 * `build` script runs `tsc` over that config inside `pnpm build`, which the
 * `suite` matrix runs on every Node version. So a type error in an `.astro`
 * page fails CI at the build, not here.
 *
 * That leaves the wiring, and a gate living only as a substring of one npm
 * script is G45's finding exactly. Each clause below is separately sufficient
 * to un-wire the check:
 *
 * 1. `packages/site`'s `build` script runs that `tsc` **before** `astro build`,
 *    with `--runExternalCode`, and **after** `astro sync`. Order matters twice:
 *    after the build, a red type error still ships a `dist/`; and without the
 *    sync, a fresh checkout has no `.astro/types.d.ts` to check against.
 * 2. The root `build` script still delegates to it, so `pnpm build` reaches
 *    the check at all.
 * 3. The mapper is a dependency of that package, pinned exact, because its code
 *    runs inside the check (ADR-0268).
 * 4. `tsconfig.astro.json` maps `.astro` through it. Without the entry `tsc`
 *    passes having read no `.astro` file.
 *
 * ⚠️ **It proves the wiring, never the checker's verdict** — G40's stated
 * limit and G44's, reached again. That observation is the planted type error
 * recorded in ADR-0268.
 *
 * See docs/gates.md, row G50 (astro-types).
 */

import { API } from 'typescript/sync';
import { describe, expect, it } from 'vitest';
import { readRepoFile } from './repo.ts';

const SITE_MANIFEST = 'packages/site/package.json';
const ROOT_MANIFEST = 'package.json';
const ASTRO_CONFIG = 'packages/site/tsconfig.astro.json';
const MAPPER = '@astrojs/ts-content-mapper';
const CHECK = 'tsc -p tsconfig.astro.json --noEmit --runExternalCode';

interface Manifest {
  readonly scripts?: Record<string, string>;
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
}

function manifest(path: string): Manifest {
  return JSON.parse(readRepoFile(path)) as Manifest;
}

/** A tsconfig as an object. It carries comments, so `JSON.parse` will not do. */
function parseConfig(path: string) {
  const parser = new API();
  try {
    return parser.parseConfigFileTextToJson(path, readRepoFile(path));
  } finally {
    parser.close();
  }
}

/**
 * One npm script split into the commands `&&` actually sequences.
 *
 * ⚠️ **Substring matching is not enough here, and review caught it.** An
 * `indexOf('tsc')` is satisfied by `tsc; astro build`, where a
 * failed check does **not** stop the build — the exact defect the ordering
 * clause exists for, passing the clause written to catch it. It is also
 * satisfied by `echo "tsc" && astro build`, which runs no checker at
 * all. Both are *satisfying the letter*, which is the verdict this row's own
 * register entry carries.
 *
 * Splitting on `&&` alone is what makes the difference: `;` and `|` never
 * produce a segment that *begins* with the command, so a segment test rejects
 * them by construction rather than by enumerating them.
 */
function commands(script: string): string[] {
  return script
    .split('&&')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Where a command sits in the script, matched whole: `tsc … || true` starts with
 * the right words and lets the build go on after an error.
 */
function indexOfCommand(script: string, command: string): number {
  return commands(script).indexOf(command);
}

describe('G50 — the check is wired into the build', () => {
  const script = manifest(SITE_MANIFEST).scripts?.build ?? '';

  it('runs the type check in the site build script, before `astro build`', () => {
    const check = indexOfCommand(script, CHECK);
    const build = indexOfCommand(script, 'astro build');

    expect(
      check,
      `${SITE_MANIFEST}'s \`build\` script must run \`${CHECK}\` as a command in an ` +
        '`&&` chain. Without it .astro frontmatter is typechecked by nothing, and a ' +
        'wrong-typed value reaches dist/ through a green build. ⚠️ `tsc …; astro build` ' +
        'does not count — `;` runs the build whatever the check said — and neither does ' +
        `the string appearing inside another command. Script is: ${script}`,
    ).toBeGreaterThanOrEqual(0);

    // Order, not merely presence. Checked after the build, the error is still
    // reported, and the dist/ that carries it is already written.
    expect(
      build,
      `${SITE_MANIFEST}'s \`build\` script must still run \`astro build\`: ${script}`,
    ).toBeGreaterThanOrEqual(0);
    expect(
      check,
      `the type check must run BEFORE \`astro build\`, or the output carrying the error is already written: ${script}`,
    ).toBeLessThan(build);
  });

  it('writes the generated types before it checks against them', () => {
    const sync = indexOfCommand(script, 'astro sync');

    expect(
      sync,
      `\`astro sync\` writes .astro/types.d.ts, which a fresh checkout lacks: ${script}`,
    ).toBeGreaterThanOrEqual(0);
    expect(sync).toBeLessThan(indexOfCommand(script, CHECK));
  });

  it('reaches the site build from `pnpm build`', () => {
    // The clause above is a fact about a script nothing calls unless this holds.
    const script = manifest(ROOT_MANIFEST).scripts?.build ?? '';

    // Same shape as the clause above, and for the same reason: a regex over the
    // whole string matches `echo "--filter @stacks/site run build"`, which
    // delegates to nothing. The delegation has to be a command.
    expect(
      indexOfCommand(script, 'pnpm --filter @stacks/site run build'),
      "the root `build` script must delegate to @stacks/site's build as a command in an " +
        '`&&` chain, or `pnpm build` never reaches the type check and the clause above ' +
        `pins an orphan: ${script}`,
    ).toBeGreaterThanOrEqual(0);
  });
});

describe('G50 — the check can read `.astro`', () => {
  it('declares the content mapper on the site package, pinned exact', () => {
    const site = manifest(SITE_MANIFEST);
    const version = site.devDependencies?.[MAPPER] ?? site.dependencies?.[MAPPER];

    expect(
      version,
      `${SITE_MANIFEST} must declare ${MAPPER} at one exact version: its code runs inside ` +
        'the check, so a range would let an install change what runs.',
    ).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('maps `.astro` through it, and changes nothing else about the check', () => {
    expect(
      parseConfig(ASTRO_CONFIG),
      `${ASTRO_CONFIG} must map .astro through ${MAPPER}, or \`tsc\` passes having read no .astro ` +
        'file. A second key is refused because an `include` or a `noCheck` would do the same.',
    ).toEqual({
      config: {
        extends: './tsconfig.json',
        contentMappers: [{ package: MAPPER, extensions: ['.astro'] }],
      },
    });
  });
});
