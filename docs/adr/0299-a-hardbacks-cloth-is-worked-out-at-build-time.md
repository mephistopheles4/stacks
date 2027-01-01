# A hardback's cloth colour is worked out at build time, and never stored in a note

A hardback is drawn as a cloth case with its paper jacket on. We hold only the front cover, which is printed on the jacket, so the cloth under it has no source: it has to be made up. `publish()` makes it up from the cover it staged, as the cover's second colour matched to one of a fixed table of cloths, and writes it to `library.json` as `clothColor`, a derived key like `coverAspect`. A cover with no second colour gets no key, and the shelf picks a cloth from the book's own colour.

**A colour typed into the note was left out.** It would be a new frontmatter key for the owner to fill in for every hardback, for a strip a few pixels high, and a colour the program had written there would read as something the owner had said about their book. Derived, it can be changed for the whole shelf by editing one table and building again. The cost is that one book's cloth cannot be corrected by hand. A typed key that wins over the derived one can still be added later, without undoing this.

**A second colour has to fill 5% of the cover.** In the trial a much smaller patch was enough, and a few yellow letters gave a book a mustard case: 9 of the 32 hardbacks on the public shelf were mustard. At 5% it is 4. The price is more neutral cloth, 12 books where there were 5.

The table and the fallback are in [`packages/core/src/cloth.ts`](../../packages/core/src/cloth.ts), a pure subpath ([ADR-0003](./0003-site-import-type-only.md)) because the build and the site both pick from it. The rule that reads the cover is in [`cloth-colour.ts`](../../packages/core/src/covers/cloth-colour.ts).

## How this was decided

- **2026-12-31** — The owner picked the look from three, and the rule was counted on the public shelf's 32 hardbacks (STACKS-71).
