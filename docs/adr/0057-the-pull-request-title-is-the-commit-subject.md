# The pull request title is the commit subject, so the convention lands there

Three things, decided together because they land on one artifact:

- **Commit subject** — [Conventional Commits](https://www.conventionalcommits.org/):
  `<type>(<scope>): <subject>`. The scope is **optional**, and drawn only from
  the things that exist: `core`, `cli`, `site`, `gates`, `docs`, `ci`.
- **The body is still the paragraph.** `AGENTS.md`'s *"Commit at every green gate
  with a one-paragraph summary"* is restated, not replaced: **subject is
  conventional, body is the paragraph.**
- **Branch** — `<type>/<issue>-<slug>`, e.g. `docs/167-conventional-commits`.
  Same type vocabulary, plus three kinds that never become a commit on `main`
  and so carry no issue number: `research/`, `prototype/`, `experiment/`.

**The pull request title and body are gated**: G55 (`pr-conventions`) in
[`gates.md`](../gates.md) reads both on every `pull_request` event. The **branch
name** and the **local commit subject** are gated by nothing, for the reasons in
*[Not gated, deliberately](../gates.md#not-gated-deliberately)*: a local subject is
the string the squash discards, and a branch that never opens a pull request is
never read.

## The repository setting is the whole argument

`allow_squash_merge` is on, with `squash_merge_commit_title: PR_TITLE` and
`squash_merge_commit_message: PR_BODY`. **So the pull request title is the commit
subject on `main`, and the local subject is discarded.** A commit convention that
is not also a pull-request-title convention enforces nothing —
[#167](https://github.com/mephistopheles4/stacks/issues/167) said so, and the
setting confirms it rather than merely suggesting it.

**Squash is the only merge method**: `allow_merge_commit` and
`allow_rebase_merge` are off, which is what makes the sentence above
unconditional. On a merge commit the local subject would survive under a
`Merge pull request #N` subject that is neither conventional nor prose.
`delete_branch_on_merge` is on, which is why the branches a harness names do not
survive their own pull request.

⚠️ **Nothing in a clone can verify any of that.** Repository settings live
outside the tree and are already in [`gates.md`](../gates.md#not-gated-deliberately)'s
*Not gated, deliberately* table for that reason. So this paragraph is the record,
and it is exactly as true as the settings page — which is the weakest claim in
this file and the one holding up the other three.

⚠️ **The same setting means the one-paragraph rule already governs a string that
does not reach `main`.** `9cee3d7`'s body on `main` is the pull request body:
four markdown headings and a table, not a paragraph. That is not a violation
anyone committed — it is the rule pointing at the wrong artifact. Restating it
without saying *where* would leave it pointing there.

**So the rule binds the pull request, and the local commit inherits it.** Write
the paragraph on the local commit as before, because a commit that never gets a
pull request is still the record; put the same shape on the pull request,
because that is the copy that survives.

⚠️ **The paragraph and the pull request template are not two conventions, and
saying which wins is the whole point of this paragraph.**
`.github/pull_request_template.md` asks for five sections, two of which may not
be deleted. **The paragraph leads `## What changed, and why`; the template's
other sections follow it.** Left unsaid, this change would have created exactly
what #167 warned against — the repo carrying two rules for one artifact and
gating neither — because the rule it restates and the template it did not touch
both govern the squashed message body.

## The branch names

A survey of `origin` on 2026-08-19 found that every work branch already carried a
kind, so the convention mostly ratified what was there. The one real decision was
`proto/` against `prototype/`: **`prototype/` wins**, because every other prefix
here is an unabbreviated word. Branches already pushed as `proto/` are **not
renamed**, since that breaks whatever checkout somebody has of them.

**A branch the harness named is exempt.** The name exists before a session can read a
rule about it, and mandating a `git branch -m` buys a tidier `git branch -r` at
the cost of fighting the tool. ⚠️ **The stronger reason is that those branches
do not last**: the merge deletes the branch. **The
convention is for branches that outlive their pull request**, which is what
`research/`, `prototype/` and `experiment/` are, and what `pnpm worktree <branch>`
makes. A `/` in the name is already flattened to `-` there
(`scripts/worktree.ts`), so `docs/167-conventional-commits` becomes
`../stacks-docs-167-conventional-commits`.

## Why the title can be a gate

Clause A of [ADR-0054](0054-a-check-is-a-gate-or-a-trend.md) asks whether a red's
remedy is *reachable*, not who typed the fault. Anybody with write access can edit
any pull request title or body — including on a pull request from a fork, in one
click, with no push from its author — so nobody is stranded by this red. It reads
the title on `pull_request`, never `commit-msg`.

## What this does not buy

⚠️ **`git log --oneline` does not become filterable retroactively.** 135 commits
carry prose subjects and none of them is rewritten —
[ADR-0025](0025-history-not-rewritten.md) settled that. The prefix starts here,
so `git log --grep='^fix'` returns a partial answer for a long time. Stated
because a convention adopted for filterability that silently returns a subset is
worse than no filter.

**The narrative subject survives, which is why this was cheap.** Conventional
Commits constrains the prefix, not the sentence: *"The scoreboard said CodeQL does
not block, two days after it started blocking"* becomes
`docs(gates): the scoreboard said CodeQL does not block, two days after it
started blocking`. This repo's history is its best documentation and the change
is additive to it.

⚠️ **No length cap, and that was measured rather than waived.** The conventional
72-character subject is already exceeded by **46 of 135** subjects on `main` —
34% — with a median of 68 and a longest of 103. A cap the repo's own history
fails a third of the time is a comment. The paragraph carries what does not fit,
as it always has.

## How this was decided

- **2026-08-19** — **The ticket's central question answered itself from a
  repository setting, and the answer was stronger than the argument for it.**
  #167 reasoned that squash-merging makes the pull request title the commit
  subject. `gh api repos/mephistopheles4/stacks` says
  `squash_merge_commit_title: PR_TITLE`, `squash_merge_commit_message: PR_BODY` —
  so it is a configured fact, not an inference about how the button behaves.
  Recorded because it also produced the finding the ticket did not have: the
  *body* rule has the same problem as the subject rule, and nobody had noticed
  because the pull request bodies here are good.

- **2026-08-19** — **The branch survey was run against stale refs, and the review
  caught it.** `git branch -r` in a fresh worktree reports whatever was last
  fetched: it showed 24 work branches including three `claude/*` and
  `166-agents-md`, and a `git fetch --prune` reduced that to 20 with no
  exceptions at all. The first draft of this record therefore built its central
  table — and a *"3 of 24"* claim in `gates.md` — on branches that no longer
  existed. `AGENTS.md` warns about exactly this for `pnpm worktree`: *"any base
  you did not check is whatever was last pulled"*, and *"that is the one failure
  here that says nothing"*. It says nothing about branch listings either. The
  corrected figure makes the argument stronger, which is the part worth
  distrusting: a stale measurement that flatters the conclusion is the one nobody
  re-runs.

- **2026-08-19** — **The subject-length count was one too high, and the cause was
  the shell.** `git log --format=%s | awk 'length($0)>72'` through Git Bash
  returned 47; PowerShell returns 46. One subject is exactly 72 characters and
  the line arrived carrying `\r`. `CLAUDE.md` already bans Bash on this machine
  for silent failure, with a different example; this is the same rule earning its
  keep on an off-by-one that would have shipped as a measured fact inside a
  paragraph about measuring rather than waiving.

- **2026-08-19** — **The ticket's premise about branches was wrong even before the
  prune.** *"Branches: `claude/<slug>-<hash>`"* described 3 of 24 then and 0 of 20
  now. The other prefixes turn the branch half from a proposal into a ratification
  with one genuine open question (`proto/` against `prototype/`). Worth logging
  beside the same session's other correction: both of the ticket's *"what is true
  today"* claims were about artifacts nobody had counted, and both were off.

- **2026-08-19** — **A review asked for a conditional clause in three files, and
  the setting was the cheaper place to put it.** CodeRabbit was right that
  *"this repo squash-merges, so the title reaches `main`"* held only on one of two
  enabled paths. The fix it proposed — qualify the sentence in `AGENTS.md`,
  `CONTRIBUTING.md` and the pull request template — would have re-spent the
  duplication the commit before it had just cut, to remove an ambiguity that
  misled nobody into a wrong action. `allow_merge_commit` was turned off instead.
  Worth logging as a shape rather than as an event: **when a documented claim is
  conditional because a setting permits a path nobody uses, changing the setting
  is a smaller diff than qualifying the prose, and it removes the case instead of
  describing it.** The trade is that the claim now rests on something no clone can
  check, which is why the paragraph above says so.

- **2026-08-19** — **The same review's major finding was correct, and the row it
  hit had been inconsistent with itself.** `docs/gates.md` claimed CI cannot see a
  branch name in any form a spec could assert; `gates.yml` runs on
  `pull_request`, where `github.head_ref` carries it — on the same event as the
  pull request title the row conceded as a defensible surface one clause earlier.
  The conclusion did not move, because the disqualification was always coverage
  rather than visibility: `head_ref` exists only on a pull request, so a branch
  that never opens one is never checked. Logged because the defect was **two
  halves of one sentence disagreeing**, which is the cheapest kind to catch and
  the kind three humans and two review agents had already read past.

- **2026-12-28** — The title and body have been gated since 2026-09-03 (G55), and
  the page still carried the older argument against it, with its closing entry.
  Both are gone. The branch survey is cut to its result, and the merge settings
  were checked against GitHub (STACKS-67).
