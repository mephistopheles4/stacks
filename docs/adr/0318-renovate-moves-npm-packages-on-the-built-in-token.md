# ADR-0318 — Renovate moves the npm packages, on the token GitHub gives every run

**Date:** 2027-01-02
**Status:** accepted, as a trial
**Issue:** STACKS-92

## Decision

**Renovate takes over the npm updates, from a workflow in this repository.**
Dependabot keeps the GitHub Actions, the security updates and the alerts. The trial
runs for three weekly rounds, and then the owner keeps it or goes back.

- **Exactly one of the two opens the npm updates.** Dependabot's npm limit is 0 while
  Renovate is live, its rules stay in place for the way back, and G78 (`renovate`) is red
  when both open them or neither does.
- **The token is the workflow's own `GITHUB_TOKEN`.** It ends with the job, so there is
  no app, key or secret to keep.
- **A session starts `gates` on each pull request, once, when its turn to merge comes.**
  GitHub holds the runs of a pull request this token opened or updated. The steps are in
  [`docs/commands.md`](../commands.md#renovate--the-npm-updates).
- **Held means "needs a named check before it moves", never "stay behind".** What is
  held waits on a public dashboard issue with its harm, its check and the end of the
  hold, and gets a pull request only on a tick. No held version waits more than four
  weeks without a look.
- **The settings live in `.github/renovate.json`**, each with its reason beside it. It
  extends no preset, so no rule arrives from outside.

## Why

Dependabot opened pull requests that conflicted with each other in the lock file, never
moved the `overrides` or pnpm itself, and left what it ignores with nobody to look at
it. Renovate groups the updates, rebuilds a conflicted branch by itself, moves the
overrides, and lists what is held.

**What the token can do is the price.** At each run an outside program holds a token
that can write to this repository for at most 30 minutes. It can't push to `main`, write
a check or a status, change a workflow or read a secret.
[`docs/threat-model.md`](../threat-model.md#updates-and-ci) says what is left, and the
owner accepted it.

## What was turned down

- **The hosted Renovate app.** Somebody else's service would hold lasting write access.
- **A GitHub App of our own, with a key.** Its pull requests would start `gates` with no
  hand, but the key is a lasting secret to guard. It is the fallback if a session's start
  turns out not to work, and a new decision for the owner.
- **Starting `gates` with `workflow_dispatch`.** GitHub doesn't count such a run for a
  required check in a ruleset.
- **A dispatched run that reports `gates` as a commit status.** GitHub would count it,
  but the job would hold the permission to write the very green that merging trusts.
- **Cancelling an approval on every push.** The owner does not want to approve twice. A
  rule for sessions stands in its place: compare the newest commit before touching a
  branch.

## What it costs

- **One start by a session for each pull request.**
- **A security update can duplicate a Renovate pull request.** We then close Renovate's.
- **The image and the Node version are moved by hand.** Nothing says when they are old.

## How this was decided

The owner asked on 2027-01-02 whether the Dependabot pull requests could be taken care
of, agreed to a trial, and accepted the token's risk for it. The lead chose the built-in
token over a key. The session that built it chose the image from GitHub's own registry,
and `rangeStrategy: bump`, which raises the range in the manifest with the lock file as
Dependabot does.
