# The site may only `import type` from `@stacks/core`

A *value* import from `@stacks/core` drags `node:fs` and sharp into the browser bundle and the shelf silently never boots. The bar is statement-level: inline `import { type X }` is rejected too, because under bundler resolution the statement survives type erasure.

Runtime values the site genuinely shares live in pure subpaths that import nothing: `@stacks/core/shelf-order`, `@stacks/core/subjects` and `@stacks/core/cloth`.

The companion rule is no logic in `.astro` files. Every mutation scope and every complexity population globs `*.ts`, so logic in an `.astro` file is counted by nothing. The frontmatter is typechecked, by TypeScript inside `pnpm build` (G50, `astro-types`; [ADR-0268](./0268-one-compiler-and-one-linter.md)).

## How this was decided

*The entries of July 2026 are verbatim from the Decision Log this repository kept from July 2026.*

- **2026-07-31** — **`astro check` rejected — `@astrojs/check` cannot run under TypeScript 7.** TS 7's native compiler does not expose the programmatic API the Astro language server needs (withastro/roadmap#1321). Pinning the whole repo back to TS 6 to satisfy one tool costs more than it returns, so `.astro` files stay untypechecked and the mitigation is the "no logic in `.astro`" rule above. Revisit when Astro supports TS 7.

- **2026-07-31** — `packages/site/tsconfig.json` mirrors the strictness of `tsconfig.base.json` rather than relying on `astro/tsconfigs/strict` alone. The site's `.ts` files are covered by both that config (editor) and the root config (build gate); if the two disagreed, the editor would show errors the gate misses, or worse, the reverse.

- **2026-07-31** — **`.astro` `<script>` blocks may only find elements, guard their types, and hand off.** Imports, `getElementById` lookups, an `if` guard, a call — capped at 6 non-import statements, with `function`, `class`, `=>`, `for`, `while`, `switch` and `try` banned. `instanceof` is allowed, because narrowing `HTMLElement | null` is the one thing an untypechecked file has to do for itself.

- **2026-07-31** — **The site's `import type` bar is statement-level.** Inline `import { type X }` fails the gate on purpose: under bundler resolution the import statement survives type erasure, so it still drags the module into the browser bundle — which is the whole failure being prevented.

- **2026-08-23** — **`.astro` frontmatter is typechecked inside `pnpm build`** (G50), so the entry on `astro check` above no longer describes the files. The rule stayed and its reason changed, from *untypechecked* to *counted by nothing*.

- **2026-12-28** — **The page says only what holds now** (STACKS-67): the second subpath is named, and the note about TypeScript 6 and `@astrojs/check`, both gone, is cut.

- **2026-12-31** — **The third subpath is named**, `@stacks/core/cloth`: the build and the site both pick a hardback's cloth from one table (STACKS-71).
