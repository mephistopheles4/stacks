<!-- markdownlint-disable-file MD041 -->
<!--
This file starts at `##` on purpose, and the disable above is why it is allowed
to. A pull request's top-level heading is its *title*, which GitHub renders
separately — an `#` here would duplicate it and render at heading-one size
inside the body. So MD041's "first line should be a top-level heading" is right
about a document and wrong about this one. File-scoped rather than repo-wide:
every other tracked Markdown file here is a document and does want the rule.

Most changes here are written by agents. This template is the handover note:
what changed, what protects it, and what you decided along the way.

Delete any section that genuinely does not apply — an empty heading is worse
than no heading. Do not delete the two questions.

Title: `<type>(<scope>): <subject>`. This repo squash-merges, so the title you
write here becomes the commit subject on main and this body becomes its message.

Both are checked: G55 (pr-conventions) refuses a title that does not conform and
a body that has dropped either of the two questions below. The remedy is an edit
to this pull request — no push — and editing it re-runs the check. See
docs/adr/0057-the-pull-request-title-is-the-commit-subject.md.

The type and scope lists are NOT repeated here on purpose. They live in one
sentence in AGENTS.md, which gates/pr-conventions.test.ts holds the checker to;
a copy in this file would be a third copy nothing watches, which is the drift
ADR-0026 is about. The failure spells both lists out, so the red build is where
you read them.

The two questions are read out of THIS file, as the headings ending in a
question mark. Rewording one here changes what the checker looks for; deleting
one turns the gate that reads this file red.
-->

## What changed, and why

<!--
The why matters more than the what; the diff already says the what. Lead with
the one-paragraph summary AGENTS.md asks for — the sections below follow it.
-->

## Which invariant does this touch?

<!--
Name it from AGENTS.md — the numbered invariants, the frontmatter contract, the
vault adapter contract, or a tech decision. "None" is a fine answer for docs and
tooling; say so rather than leaving this blank.
-->

## Which gate would catch this breaking again?

<!--
Name the row from docs/gates.md, or the claim in docs/spec/. If the answer is
"nothing would", say that plainly — it is useful information and sometimes the correct
outcome. It is never a reason to skip the question.

If you added or changed a gate: how did you observe it failing? A gate never
observed failing is not yet a gate.
-->

## Decisions

<!--
Did you decide anything the docs leave open — a library, an API quirk, a
workaround, a trade-off? If it is hard to reverse, surprising without context,
and a real trade-off, it earns a record in docs/adr/ — in this PR, with the
reasoning. If it is about a gate, docs/gates.md is the right home. Tick or
explain.
-->

- [ ] No decisions to record, or they are in `docs/adr/` in this PR

## Checks

- [ ] `pnpm test && pnpm build && pnpm gate:public` green locally
- [ ] No third-party copyrighted material added — no real covers, blurbs or note text
- [ ] Any allowlist entry I added in `gates/` is justified in a comment beside it

<!--
If a visual change: attach a screenshot, taken by hand into artifacts/ or from the
device check's run on this branch. The shelf is reviewed by eye and no gate can do that
part. If it changes what the shelf or a room draws, or how a finger or a tap works there:
name the commit `pnpm check:devices` ran on and give each visit's result (AGENTS.md).
-->
