# ADR-0107 — The Thoughts section is read by a CommonMark parser, and the allowlist applies to its tokens

**Date:** 2026-10-10
**Status:** accepted at the owner's sign-off on [#411](https://github.com/mephistopheles4/stacks/issues/411), 2026-10-10; built in [#415](https://github.com/mephistopheles4/stacks/pull/415)
**Issue:** [#411](https://github.com/mephistopheles4/stacks/issues/411)

## Decision

The `## Thoughts` extractor reads the note body with **`micromark`'s
tokenizer**, and [ADR-0106](0106-thoughts-ship-only-plain-prose.md)'s allowlist applies to the parser's tokens rather
than to lines of text. Where the section starts and ends, and which blocks and
inline shapes it holds, are the parser's answers. Any token outside the
allowlist withholds the whole section. The rules are in
`packages/core/src/adapters/thoughts-section.ts`, and why they are shaped so is in
the [design patterns](../spec/picked-up-book/02-design-patterns.md).

**The packages, pinned exactly in `packages/core/package.json`:**

| Package | Version | Published |
| --- | --- | --- |
| `micromark` | 4.0.3 | 2026-09-26 |
| `micromark-extension-gfm-table` | 2.1.2 | 2026-09-11 |
| `micromark-extension-gfm-footnote` | 2.1.0 | 2024-07-05 |
| `micromark-util-types`, type-only | 2.0.3 | 2026-09-26 |

The fourth names the event and token types the extractor reads, since
`micromark`'s own types re-export none of them.

The extractor calls `parse`, `preprocess` and `postprocess` and reads the
event stream. **It never compiles to HTML**: no named import of `micromark`
or `compile`, and no extension whose name ends `Html`. The package's entry
loads its compiler module whatever is imported, so the rule is about what the
extractor calls.

**Hand rules stay where no CommonMark parser can see.** They cover `%%`
comments, embeds, inline footnotes, Dataview fields, odd line endings,
wikilinks and block ids. They also cover a few raw-text guards for places
where Obsidian may draw a block's extent differently from CommonMark. An
output check runs on the shipped text after every strip and escape. The
inspector's `notes-shape` rule mirrors that check as a twin, never a shared
import.

**The math extension is out.** The prototype used `micromark-extension-math` 3.1.0
as well. Its entry point re-exports `mathHtml`, whose module imports KaTeX at load.
Its exports map offers no path to the syntax half alone. Taking it would load KaTeX
into the CLI on every build, with no call ever made to it. A hand rule does the same job with no package:
two `$` anywhere in the section withhold it, whatever escapes them, and `$$`
anywhere from the start of the body to the section's end withholds it. That
is the round-3 escape-parity leak closed by ignoring escapes, rather than by
counting backslashes. **Those two guards would stay even with the extension**:
they exist because Obsidian may end a block where the parser does not, and that
holds for the extension's math too.

## Why a parser

A line scan cannot see the structure CommonMark builds inside containers:
list items, quotes and callouts. Three rounds of #411's review each found a
shape the scan misread. Round 1 found a lone carriage return hiding
`## Notes`. Round 2 found a link definition inside a quote or a list item.
Round 3 found a fence inside a list item faking the heading, and a heading
behind a bullet.

ADR-0106's allowlist closed the shapes inside the section. Round 3 then found
13 more leaks in the allowlist's own reading of lines. The owner asked for a
prototype. It ran the same 20 invented leak shapes and 4 controls through
both extractors:

- **Hand extractor:** 13 leaks.
- **Parser:** 0 leaks.
- **Controls:** every one shipped under both.

Swapped into the whole suite, the parser passed every public-build gate. Its
31 differences, all in the extractor's own tests, were each decided in the spec.

**The size is the same, and the growth is not.** The prototype's extraction
code was about as long as the hand module. The amended design carries about
22 flat hand patterns, against the prototype's 11 and the hand module's 30 or
so, and none of the 22 reads structure. A new Markdown shape, though, is
an unknown token to the parser. So it withholds by default, and nobody has to
write a rule for it first. That is invariant 2's "an allowlist and never a
denylist", applied to Markdown structure instead of to lines.

## What it costs, against the owner's preference for fewer dependencies

The owner prefers fewer dependencies, for a smaller security surface. This record
keeps that preference as far as a parser allows:

- **The closure is small and listed.** The four packages and everything under them
  are 32 packages, a few of them types only, named with their versions in
  `packages/core/src/adapters/micromark-build.test.ts`. When this was decided every
  one was already in `pnpm-lock.yaml`, through `markdownlint` as a dev dependency.
  What changed is where the code runs: at build time, in the CLI process, over the
  owner's vault.
- **Nothing reaches a visitor.** The site may only `import type` from `core`
  ([ADR-0003](0003-site-import-type-only.md)), and the parser runs in the
  publisher's adapter only.
- **The math extension stays out**, as above, so KaTeX does not join the
  runtime.
- **No install scripts.** pnpm blocks them, and `allowBuilds` allows only
  `esbuild` and `sharp`.

**The supply-chain checks that apply:**

- **Exact pins**, the lockfile's integrity hashes, and CI's frozen install.
- **`pnpm audit --audit-level=high`** in CI reads the whole closure.
  It passes a moderate advisory by design. Dependabot's alerts are the
  instrument that sees those.
- **Release age is held by pnpm.** `minimumReleaseAge` in `pnpm-workspace.yaml` is
  seven days, and G67 (`release-age`) keeps it there. A frozen install fails on any
  younger entry in the lockfile, an exact pin included.
- **A bump of any package in the closure is its own change, on the security
  route**, not only a bump of a pin. The CommonMark rules live in
  `micromark-core-commonmark` and its siblings, which `micromark` reaches by
  caret ranges, so a lockfile refresh could move them with no pin changing. The
  footnote extension reaches the same siblings by its own ranges, so a bump moves
  both to one copy. A unit test in `core` compares every closure
  package's resolved version with a committed list, so any move is red. The
  extractor's tests and G2 (`public-build`) must pass.
- **Both update bots are kept off the family.** `.github/dependabot.yml` ignores
  `micromark` and `micromark-*`, and its alerts still report an advisory.
  `.github/renovate.json` holds the same two until somebody ticks them on its
  dashboard ([ADR-0318](0318-renovate-moves-npm-packages-on-the-built-in-token.md)).
- **The security route is one reading of the published difference, and a security
  review only when that reading shows a reason.** The reasons are an install
  script, a new dependency or a new publisher, new network, file or `eval` use, a
  looser page policy (CSP), or a change to how a private note is parsed or cleaned.
  Without one, whoever takes the bump says on the pull request what the difference
  showed. The same holds for `gsap` and `tweakpane`, which both bots are also kept
  off. Until 2027-01-02 every such bump had the review (STACKS-93).
- **Licences:** all MIT.

**Two builds of one package.** `micromark` ships a `development` build,
which carries `debug` traces and assertions, and a default build. The
development build writes its parse to stderr when `DEBUG` names `micromark`,
and the parse is the **whole note body**, private remainder included. Node
and tsx load the default build unless a `development` condition is set, for
example through an inherited `NODE_OPTIONS`, and the deploy's build child
inherits the deploy's environment. So nothing rests on that assumption:

- the adapter checks at load that `micromark` resolved to its default entry,
  and withholds every section otherwise;
- vitest's resolve conditions are set to match the CLI's, so the tests run
  the build that publishes.

## Alternatives rejected

- **Keep the hand allowlist and patch round 3's shapes.** That is the
  denylist ADR-0106 rejected, one level down. Each round found a nesting rule
  the scan had to reproduce by hand.
- **Take the math extension as prototyped.** KaTeX would load with every
  build and is never called. A hand rule that ignores escapes withholds the
  same sections.
- **Render to HTML and compare it with what ships.** That needs an HTML
  pipeline in the build, which ADR-0101 rejected for the page. A token
  allowlist needs none.
- **A different parser,** such as `markdown-it` or `commonmark.js`. Neither
  was in the lockfile, so either would have added new package versions. The
  prototype measured `micromark`.

## Consequences

- The extractor reads headings and shapes from the parse. Its own text patterns
  either withhold a section or flatten Obsidian's marks in text the parser already
  allowed. None decides where the section starts or ends. `disarmBodyText`, which cleans a provider's description before it is
  written, keeps line patterns of its own, which read wider than CommonMark, the safe
  direction for text being written.
- `insertBodySection` finds `## Notes` through the same parse, so the writer
  and the extractor cannot read a heading differently.
- The comparison with Obsidian still needs hand rules for its extras, as above.
- **What CommonMark does not settle is not verified against Obsidian's reading
  view**: no record says that check was made. Examples are lazy continuation,
  fences inside list items, `![x]` with no definition, and an escaped-bar wikilink.
  The raw-text guards withhold two of the four, fences and `![`. Any shape found to
  hide text that the parser ships becomes a withhold rule.

## How this was decided

On #411, after round 3 of move 4 stopped, in the owner's words, from chat:

> prototype it, sounds like we are overengineering it

After the prototype's three results were posted on #411:

> Adopt the parser.

The pins, leaving the math extension out, and the supply-chain checks were the plan
session's (`plan-411`), confirmed at the owner's sign-off.

**2026-12-28** — Brought up to date (STACKS-67). The page still put the math
extension to the owner as an open choice, said pnpm's release-age window was not set
and did not reach an exact pin, and said the lockfile held no other version of these
packages.

**2027-01-02** — The pins moved to `micromark` 4.0.3, `micromark-extension-gfm-table`
2.1.2 and `micromark-util-types` 2.0.3 (STACKS-93), which brings
`micromark-core-commonmark` 2.0.4, `micromark-factory-space` 2.1.0 and one new
package, `micromark-util-edit-map` 1.0.0. The published code between the versions was
read, and the old and new parsers were run through the extractor on random note bodies.
No text from below the section shipped. One rule reads differently: a `*` or `_` beside
the other mark no longer opens or closes emphasis for that reason alone, so which marks
are dropped can change. A guard that reads the text after the marks are dropped can then
change its answer: `mailto*_:x_*` was withheld as an address and now ships as
`mailto*:x*`. The text involved is always plain to see in the section.
Many short setext headings or nested containers also parse more slowly: 20,000 code points
of `a` over `=` takes 1.8 s for the extractor and the `## Notes` lookup together, against
0.2 s before, and still less than a run of `*_`.

**2027-01-02** — Renovate joined Dependabot for a trial (STACKS-96, ADR-0318), so this
page names how each bot is kept off the family. Nothing about the pins changed.
