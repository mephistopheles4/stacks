# A public build ships exactly its own files

`stacks build --public` stages a folder that is exactly what the build references — no additive leftovers — and `astro build` folds it into `dist/`. Only the basename of a `cover:` value is ever used, and every one is rewritten to `covers/<filename>`.

The folder holds `library.json`, `covers/`, `held-covers/` ([ADR-0105](0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)) and `notes/` ([ADR-0100](0100-the-thoughts-section-is-read-by-one-adapter-method.md)). Each of the three subfolders is pruned to exactly the files this build wrote, but only where an earlier `library.json` shows that this tool stages there: `--assets ~/Pictures` must not empty somebody's folder. Which books ship is one question with one answer: every book not marked `private` ([ADR-0170](0170-private-is-the-only-control-on-a-wishlist-book.md)).

**No build writes the share image.** `og.png` is committed brand art in the folder this stages into. A build that rendered its own would silently overwrite the designed card, since both are a PNG at the same path.

The staging was additive once, which was a leak rather than untidiness: building from a real vault and then running a gate that stages the fixture vault replaced `library.json` while every real cover stayed behind, each filename a slug of a real title, with the gate reporting clean because it greps text files and those are JPEGs.

## How this was decided

*The entries of July and August 2026 are from the Decision Log this repository kept from July 2026, newest last. What no longer holds has been taken out of them.*

- **2026-07-31** — **The grep gate reads the built folder, not `library.json`.** The JSON is already covered by unit tests; what matters is what actually ships, including anything Astro inlined into HTML or a bundle. `pnpm gate:public` also fails if the canary is *absent from the fixture vault*, because a gate that greps for a string nobody planted passes no matter what the build contains.

- **2026-07-31** — **`stacks build --public` stages a folder; `astro build` folds it into `dist/`.** Two steps, so the CLI never needs to know how the site is built and the site never needs to know where the vault is.

- **2026-07-31** — **Only the basename of a `cover:` value is ever used.** `cover:` comes from a hand-edited note, and joining it to a path unchecked would let `../../..` stage arbitrary files into a public build. Tested.

- **2026-07-31** — **A public build ships exactly its own covers.** `copyCovers` was additive, which was a leak rather than untidiness: build from the real vault, then run either gate — both stage the *fixture* vault into the same folder — and `library.json` was replaced while thirty-three real covers stayed behind, each filename a slug of a real title, with the gate reporting the build clean because it greps text files and those are JPEGs. The staged folder is now exactly what the build references. That also settles the filename question generally: a cover named after a book in the index beside it reveals nothing the index does not. Every `cover:` is rewritten to `covers/<filename>`, so a hand-edited `//elsewhere.example/x.png` cannot make a visitor's browser fetch from a third party.

- **2026-08-01** — **The private fixture exists so the filter is testable.** An assertion that no private book ships passes trivially over a vault that never had one, which is the same trap `gate:public` closes by failing when its canary is missing. `fixtures/vault/Library/A Book Kept Back.md` carries `private: true`. It has carried a cover since the held tier was added, so that a private cover is tested too.

- **2026-07-31** — **What the providers' terms say about cover art.** The binding constraint is the terms, not copyright in the abstract. Open Library's docs contemplate download and public display, ask that you not crawl, and appreciate a link back. Google's API terms bar permanent copies and public display of API content and require "powered by Google" plus a prominent per-result link. Apple conditions promotional content on placement beside a store badge linking to a purchase page — and book covers are not among the content types its terms enumerate at all. What the site does about it is [ADR-0013](0013-cover-provenance-and-rehosting.md).

- **2026-12-28** — **Four things that had ended left this page** (STACKS-67): that a public build holds wishlist books back ([ADR-0170](0170-private-is-the-only-control-on-a-wishlist-book.md)), that it carries Open Library covers only ([ADR-0013](0013-cover-provenance-and-rehosting.md) replaced that the next day), that it renders the share image, and that two gates each stage their own input, since one of the two is retired.
