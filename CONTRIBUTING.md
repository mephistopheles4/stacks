# Contributing

Most of this repository is written by AI agents, and that is the assumption
everything here is built on. The bar is not "did a careful person read it" — it
is "does a machine say it still holds". If you are an agent, this file is your
contract; if you are a person, it is the same contract.

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [The short version](#the-short-version)
- [Git hooks arrive with `pnpm install`](#git-hooks-arrive-with-pnpm-install)
- [Read these first](#read-these-first)
- [What a change has to do](#what-a-change-has-to-do)
- [Wait for the event, not for a time](#wait-for-the-event-not-for-a-time)
- [Never, under any circumstances](#never-under-any-circumstances)
- [Pull requests](#pull-requests)
- [Optional: the engineering skills](#optional-the-engineering-skills)
- [Reporting something you cannot fix](#reporting-something-you-cannot-fix)
- [Conduct](#conduct)

<!-- END doctoc -->

## The short version

```bash
pnpm install
pnpm test && pnpm build && pnpm gate:public
```

Those three are the contract. What is open is on Linear, team `STACKS`, not in
a file; see [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md).
CI runs all three on Node 24 as a single required check called `gates`; `main` takes no direct pushes. A three-device
BrowserStack check runs in CI after merge, on `main` only. A change to how the shelf looks or answers a
touch also runs it before merge, from the owner's computer, so a contributor never needs the key
([ADR-0171](docs/adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).

**Those three are the behavioural contract, and they are not the whole of
`gates`.** It also requires a `style` job, so a tree that passes all three can
still take a red. Run these before pushing:

```bash
pnpm lint && pnpm format:check && pnpm toc --dryrun
```

`pnpm format` rewrites the tree and is the whole remedy for the second;
`pnpm exec oxlint --fix` repairs about a quarter of what the first reports and
the rest is read. `pnpm toc` is the remedy for the third. All are in
[`docs/commands.md`](docs/commands.md).

## Git hooks arrive with `pnpm install`

⚠️ **This is the one thing in this repository a person does not opt into.** (A
Claude Code session gets one more: the `PreToolUse` hook in
`.claude/settings.json`, which sends its test runs through athanor. It gates
nothing either, and it never runs for a person.) `husky` is
a dependency and `prepare` is a lifecycle script, so `pnpm install` installs two
git hooks for you without asking:

- **on commit** — Prettier over your staged files, which rewrites them in place;
  plus a warning if `stryker.floors.json`'s stamp has gone stale.
- **on push** — `pnpm lint`, which refuses.

**They buy speed and nothing else.** Every one of those checks already refuses in
CI, so the hooks find a slip in three seconds instead of three minutes. They add
no coverage whatsoever.

**The three commands above remain the only contract.** A hook is not a gate and no
hook is a required check. If yours is broken, if you skip it with `--no-verify`,
or if it never installed, **you still pass every gate** — that promise is
unchanged, and `--no-verify` is a supported way to work rather than a loophole.

[ADR-0083](docs/adr/0083-hooks-arrive-with-pnpm-install.md) records why this was
worth breaking the *everything else is optional* posture for, and
[`docs/commands.md`](docs/commands.md) covers both hooks and the opt-in CRAP print.

**One-time setup, so `git blame` skips the reformat commit** — GitHub already
does this from the default branch, and a local clone needs telling once:

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

## Read these first

| | |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | the invariants and the contracts — the rules that must not break |
| [`docs/adr/`](docs/adr/) | every choice already made, and why — read before contradicting one |
| [`docs/gates.md`](docs/gates.md) | which rule each gate protects, and which rules are protected by nothing yet |
| Linear, team `STACKS` | what is open, in flight or waiting on the owner |

**The rules live in those files, not in this one.** They are deliberately not
restated here. A rule written down twice is a rule that will be true in one
place and false in the other — this project has the scars to prove it, and
[`docs/gates.md`](docs/gates.md) opens with the list.

## What a change has to do

**Arrive with a gate, or a reason it needs none.** A behavioural change that
nothing can fail on is a change nobody can protect. The pull request template
asks which invariant you touched and which gate would catch its regression;
"none, because…" is an acceptable answer, and a common one for docs.

**Prove the gate can fail.** A gate never observed failing is not yet a gate.
Write it, watch it go red against the real defect, then fix. If it was green the
moment you wrote it, break something on purpose and show that it noticed. Every
row in the scoreboard was held to this and several failed the first time.

**A new row lands with its register entry, in the same commit.** Add a row to
[`docs/gates.md`](docs/gates.md) and it owes a matching section in
[`docs/log/2026-08-20-gate-register.md`](docs/log/2026-08-20-gate-register.md) carrying **five verdicts — one
bullet each for weakening, satisfying the letter, routing around, vacuous green
and decay — a date, and an observed-red line**, plus a disposition
(`gated` / `repaired` / `accepted` / `declined`) wherever a finding survives.
`repaired` means this change closes the finding. `gated` means it is real and
still open, and you name the check that would close it. `accepted` means it stays
open by a decision already written down. `declined` means a check was possible and
you chose not to build it; say why. If a finding turns out to be wrong, correct
the verdict and give it no disposition.
Row G41 (`gate-register`) holds the two documents to each other in both
directions, so a row without an entry is a red build rather than a thing
somebody notices later. **That is what stops the rule above being a sentence the
author remembers to write** — write the observed-red line when you observe it,
because reconstructing it weeks later is the decay this repo keeps cataloguing.

**Log decisions in the same commit.** When you decide something the docs leave
open, and it is hard to reverse, surprising without context, and a real
trade-off, it goes in [`docs/adr/`](docs/adr/) in the commit that makes the decision, with the *why*.
Not the next commit. A record says only what holds now: edit it when part of it
changes, and delete it when it is replaced, by
[these steps](docs/adr/README.md#when-a-decision-changes). A lesson about a gate goes to [`docs/gates.md`](docs/gates.md) instead.

**Do not batch.** One green gate, one commit, one paragraph explaining what
changed and why. Commit messages here carry reasoning, not summaries — read the
recent history before writing one.

**Write the subject and the paragraph on the pull request, not only on the
commit.** This repo squash-merges, so the title you put there becomes the subject
on `main` and the body becomes its message. The shape and the scope vocabulary
are in [ADR-0057](docs/adr/0057-the-pull-request-title-is-the-commit-subject.md).

**Both are checked, and the remedy is an edit rather than a push.** G55
(`pr-conventions`) reads the title and the body on every pull request event,
`edited` included, and refuses a title that is not `<type>(<scope>): <subject>`
or a body that has dropped either of the two questions the template says may not
be deleted. The failure names which fault it is. **You do not need to force-push
to clear it** — edit the pull request, and the check re-runs. Anybody with write
access can make that edit, including on a pull request from a fork, which is what
makes this red's remedy reachable for whoever hits it. **The branch name is not
checked**, and its reason is a different one: `github.head_ref` exists only on a
pull request, so a branch that never opens one would never be read, and a check
firing on some branches while reading as covering all of them is worse than none.

**If a gate defeats three distinct approaches, stop.** Write up what you tried in
`docs/blockers.md` and end the session. Thrashing against a red gate is how a
gate ends up weakened to make it pass.

## Wait for the event, not for a time

A test that waits a fixed time, or bounds how long something took, passes or
fails on how busy the machine is. G77 (`test-hygiene`) refuses a timer, a
stopwatch, an elapsed-time bound, a wait with its own deadline, a limit under
60 s and a sync child process with no `timeout` in any test. No comment lifts
it. When a test needs to wait, in this order:

1. **Wait for what you check**, with `until` from `gates/test-kit.ts`. It has
   one long deadline that only ends a hang, and takes no time from you.
2. **For "nothing more comes"**, make something later happen on the same path,
   and see it arrive with nothing before it. A quiet pause shows nothing.
3. **For "it does not wait"**, hold the slow part back with a promise you
   resolve, and check the answer comes first.
4. **For the product's own times**, fake timers (`vi.useFakeTimers`, which
   fakes `Date` too), or a clock the code takes as an argument. A function
   that takes a clock gets a fixed one, `() => 0`, and not `Date.now`.
5. **For "it is fast"**, count the work (calls, reads, parses). Where only
   time will do, compare growth with `growthRatio` from the kit, never an
   absolute bound.
6. **If none of these fits**, name the test to the owner with what you tried.
   Do not add an exception.

## Never, under any circumstances

**No third-party copyrighted material, ever.** Not a real book cover, not a real
blurb, not a real note body. The vault in `fixtures/` is invented, and the provider
replies beside it keep only facts about real books, such as titles and ISBNs — see
[`fixtures/README.md`](fixtures/README.md). Real covers exist at runtime
only, downloaded into a vault that is gitignored. This is the easiest rule to
break by accident and the most expensive to undo, so it is also a gate: G13
fails on any committed binary outside the generated fixture covers, the named
brand and CC0 files, the scriptorium's own drawn shapes, each room's globe pictures, and the baked rooms in
`packages/site/public/rooms/` with their light pictures in `packages/site/public/room-lights/`, which
are credited in each room's `SOURCES.md`
([ADR-0162](docs/adr/0162-the-rooms-directory-is-allowed-on-its-sources-file.md)).
BrowserStack's logo, for the README's credit, is in
[`docs/brand/browserstack/`](docs/brand/browserstack/README.md) with a note on whose it is. It is an
SVG, which G13 does not read.

**No note bodies anywhere near a build.** The vault is somebody's private
reading notes. Only what invariant 2 allows leaves the vault, and the parser
has no field to put a body in — keep it that way.

**Never weaken a gate to make it pass.** If a gate is wrong, say so in the pull
request and change it deliberately, in its own pull request, with the reasoning. The
allowlists in `gates/` are the obvious temptation: they are small, they are
easy to append to, and every entry is a permission. They reverse-assert for
exactly that reason — a stale entry fails.

## Pull requests

`main` is protected: pull request required, with an approving review from the
owner, `gates` must pass, CodeQL must find
no new high-or-above security alert, no force-push, no deletion, and no bypass
for anyone including the owner. Branch from `main`, keep
it current, and let CI report before asking for a merge. A pull request
merges as one of GitHub's stacked pull requests, never with `gh pr merge`: a
stack with `gh stack merge`, a single pull request with the asynchronous merge,
as [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md#merge-it) says.

The owner is the only reviewer, so no second person reads a change. That is why
the gates have to be worth trusting.

## Optional: the engineering skills

The owner works on this repo with Claude Code and a set of
[engineering skills](https://github.com/mattpocock/skills) installed. The
per-repo configuration they read lives in [`docs/agents/`](docs/agents/):
where issues are tracked and the triage label vocabulary. How to consume the
domain docs is in `AGENTS.md`.

**None of it is required, and none of it is a condition of contributing.** The
three commands at the top of this file are the contract. A contributor with no
skills installed — or no agent at all — must be able to pass every gate, and if
that ever stops being true it is a bug in this repo, not in your setup. Nothing
under `docs/agents/` is read by any gate, any script, or CI, except that G76
checks the table of contents in `issue-tracker.md`.

They are written down because a workflow that lives only in one person's head
is the same failure this project keeps gating against: a documented claim that
nobody else can check. If you don't use them, the files cost you one directory
you can ignore.

## Reporting something you cannot fix

Open an issue with what you saw and what you expected. There are two forms —
a defect and an idea — and every field on both is optional except the first.
A blank issue is still available and still a perfectly good issue.

If it is a security issue, see [`SECURITY.md`](SECURITY.md) instead — don't open
a public issue.

## Conduct

[`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — Contributor Covenant 2.1,
unmodified apart from the contact address and a note about what a single
maintainer can and cannot escalate. Reports go to the address in that file, not
to the issue tracker.
