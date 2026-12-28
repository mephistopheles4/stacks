# The site may only `import type` from `@stacks/core`

A *value* import from `@stacks/core` drags `node:fs` and sharp into the browser bundle and the shelf silently never boots. The bar is statement-level: inline `import { type X }` is rejected too, because under bundler resolution the statement survives type erasure.

Runtime values the site genuinely shares live in pure subpaths that import nothing: `@stacks/core/shelf-order` and `@stacks/core/subjects`.

The companion rule is no logic in `.astro` files. Every mutation scope and every complexity population globs `*.ts`, so logic in an `.astro` file is counted by nothing. The frontmatter is typechecked, by TypeScript inside `pnpm build` (G50, `astro-types`; [ADR-0268](./0268-one-compiler-and-one-linter.md)).

## How this was decided

*The entry of July 2026 is verbatim from the Decision Log this repository kept from July 2026.*

- **2026-07-31** — **`astro check` rejected — `@astrojs/check` cannot run under TypeScript 7.** TS 7's native compiler does not expose the programmatic API the Astro language server needs (withastro/roadmap#1321). Pinning the whole repo back to TS 6 to satisfy one tool costs more than it returns, so `.astro` files stay untypechecked and the mitigation is the "no logic in `.astro`" rule above. Revisit when Astro supports TS 7.

- **2026-08-23** — **`.astro` frontmatter is typechecked inside `pnpm build`** (G50), so the entry above no longer describes the files. The rule stayed and its reason changed, from *untypechecked* to *counted by nothing*.

- **2026-12-28** — **The page says only what holds now** (STACKS-67): the second subpath is named, and the note about TypeScript 6 and `@astrojs/check`, both gone, is cut.
