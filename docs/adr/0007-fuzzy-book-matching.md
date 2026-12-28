# Matching a book is fuzzy, not exact

`isProbablySameBook` accepts equal normalised forms, or high token containment one way with substantial overlap the other, or a shorter title-and-author of three tokens or more that is almost wholly contained in the longer one and starts with the same token.

The normal form keeps letters and digits of every script, and drops accents, English articles and punctuation. The Cyrillic й, ў and ї are letters, not accented ones.

Found by running the tool for real: exact matching cannot tell that "Thinking in Systems" and "Thinking in systems : a primer" are one book, so it makes a second note for one book.

Two guards keep that looseness from over-matching. A title carrying a **derivative marker** — summary,
workbook, study, guide, companion, analysis, takeaways, abridged, journal — is
never the same book as one that does not, in either direction. And **containment
requires the shorter title to begin the longer one** at its first token, because
a subtitle extends a title at the end while words in front of it announce a
different book.

`add` and `import` have a second pass, `probablyShelved`. It compares all of a book's
authors first. Only when nothing matches is one shared full author name enough,
because an export often names just one of them, and then the titles must be equal
up to a colon.

## How this was decided

*The entries of July and August 2026 come from the Decision Log this repository kept then, newest last; some are shortened.*

- **2026-07-31** — **Dedupe by title+author is fuzzy, not exact.** Also found by running it: adding a book by its short title created a second note beside the one carrying its subtitle. Exact equality of the normal form cannot match a title carrying its subtitle against one that isn't. `isProbablySameBook` requires high token containment one way and substantial overlap the other, which still keeps two different books by the same author apart.

- **2026-07-31** — **Dedupe matches against an in-memory set, not by re-reading the vault per book.** `bookExists` re-parses every note on each call, so an import was a full vault scan per book; worse, in a dry run nothing is written, so a book duplicated *inside one export* would not be found and the run would claim it was adding both.

- **2026-08-08** — **A companion volume is named, not scored, because no threshold can separate it from a subtitle.** *The Power of Now* against *The Power of Now Journal* — two real Eckhart Tolle books — scores 0.967 forward and 0.833 back, and passes the 0.9/0.6 rule above. *Thinking in Systems* against *Thinking in Systems: A Primer*, which is one book and **must** match, scores 0.971 and 0.857. Four thousandths apart, opposite right answers: token overlap cannot tell "subtitle added" from "companion volume sold beside it", so no retuning of the thresholds is available. `journal` joins `workbook` and `companion` in `DERIVATIVE` instead. That list is a denylist and grows only on evidence — each word silently refuses a real book whose title carries it — so `notebook`, `planner` and `diary` are deliberately left out until one of them costs something.

- **2026-08-08** — **`MAX_PREFIX_DRIFT` was suspected first and was not the cause.** The containment rule does produce this shape — a bare "12 Rules for Life" matched *Beyond Order: 12 More Rules for Life*, because `Beyond Order:` is two tokens and the drift allowance is two. But measured over real pairs (the vault's labels, the recall corpus's, and eight adjacent works), tightening the allowance to 1 or to 0 changes **no verdict at all**: the live false positives run through the scored rule, not containment, and the one containment case stopped mattering once the shorter title carried its subtitle. Recorded because the wrong diagnosis was stated confidently before it was measured.

- **2026-12-28** — **The head names the third way two titles match and the second pass `add` and `import` make.** Both were in the code and not here (STACKS-67).
