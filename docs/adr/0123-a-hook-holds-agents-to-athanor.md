# ADR-0123 — A hook holds agents to athanor, silent on failure, and no agent's run falls back to the host

**Date:** 2026-10-24
**Status:** accepted. Issue [#513](https://github.com/mephistopheles4/stacks/issues/513);
the comment's shape and the mutation rules are the owner's choices, relayed
on 2026-10-24.

## Decision

`.claude/settings.json` runs `scripts/agent-test-guard.ts`, whose decision is in
`scripts/lib/agent-test-guard.ts`, as a `PreToolUse`
hook on Bash and PowerShell. While `athanor --version` works it refuses the host
runs that have an `athanor run` equivalent — `pnpm test`, `typecheck`, `lint`,
`build`, and `vitest`, `tsc --noEmit` and a scoped Stryker run invoked directly
— and names the athanor form. A full mutation run from an agent is refused
whatever athanor's state, and inside `athanor run --` too, with no fallback.
Everything else is silence, a fault
in the hook included. The hook is TypeScript
run by Node's type stripping, with `node:` built-ins only.

**When athanor can't run the tests, an agent's run doesn't move to the host.**
With Docker down, the session starts Docker; if it won't start, CI runs the
suite. After exit 124 or 137 it runs a smaller part, or raises the limit in the
root `package.json`. After 125 it does what athanor's message says, and
leaves the run to CI if that doesn't help. The refusal says so.

The hook still lets a guarded run through for the shell comment
`# --host-fallback=<reason>` on the command's own line. The comment is for a
machine where nothing else holds test runs to athanor, and the refusal doesn't
offer it.

A scoped mutation run goes through `athanor run --`, printing its report on
standard output into `artifacts/stryker/scoped/`, never `current/`; there is no
named `mutation` command.

## Why

[ADR-0122](0122-athanor-runs-the-suite-in-a-sealed-container.md) made athanor
the default and wrote the rule down, and two sessions skipped it in one day.
grimoire had closed the same gap with a hook (its issue 377), and this ports
that one's tokeniser and probe; the command table is this repo's.

**Silence rather than an allow**, because a hook that answers *allow* skips the
owner's permission prompt for the call. **Silence on a fault**, because a guard
that failed closed would stop all work in the repo, and the hook is a nudge
that shows a skip, not a control.

**No host run for an agent**, because several suites at once can bring the
machine down. The owner's own hook, in [the pact](https://github.com/mephistopheles4/the-pact/pull/1170),
refuses every test run on the machine while Docker answers, whatever reason it
gives, so a refusal here that offered the comment would send a session into a
second refusal. The cost, accepted: with Docker broken, a session waits for CI.

**A comment rather than grimoire's `--host-fallback=<reason>` flag**, measured
against the tools: `tsc` rejects an unknown option (TS5023), and `oxlint` and
`vitest` parse their own, so a flag would fail the very run it permits. Both
shells ignore a comment and the hook reads it from the text. The cost, accepted:
the run itself prints no note, and the reason is visible only as part of the
command.

**Type stripping rather than `tsx` or an `.mjs` file**: it works in a fresh
worktree before `pnpm install`, which is where a `tsx` hook would print an
error on every call, and `typecheck` and `lint` still cover it. Measured on
Node 24.22: nothing on stderr.

**A full mutation run is refused with no fallback** because its cost — 13–18
minutes of every core — is the thing the rule exists to stop, and a broken
athanor does not make it cheaper. A full report comes from the nightly's
artifact or the owner.

**The scoped report comes back on standard output** because the recipe uses the
`--` form, where the files to mutate are named on the line, and a command given
that way brings back only what it prints. **It goes to `scoped/`**
because `deploy:site`'s zero-mutant check reads `current/mutation.json`, and a
partial report there would refuse the deploy.

## Consequences

- It is a second thing that arrives unasked, after husky's hooks
  ([ADR-0083](0083-hooks-arrive-with-pnpm-install.md)), and on the same terms:
  it gates nothing, and a contributor without it passes every gate.
- Only Claude Code runs the hook. Every other agent follows the rule in
  `AGENTS.md` unheld, and nothing in CI reads `.claude/`.
- A checked-out branch's own version of the script runs on every shell call in
  a session on that branch. That opens no path a branch's `pnpm test` did not
  already open; the owner decided against a security review of it.
- Every shell call costs a Node start: 219 ms median against 151 ms for a bare
  `node`, measured on the owner's machine.
- `--incremental` counts as scoped, so it is refused on the host while athanor
  works, and in athanor it has no results file to reuse and runs everything.
- Rollback is deleting the `PreToolUse` entry; the written rule stands without
  it. To let agents fall back to the host again, restore the refusal's wording
  and the rule in `AGENTS.md`; the hook still reads the comment.

## Alternatives rejected

- **A fixed note from the hook** on a named fallback, as well as the comment.
  The owner chose the comment alone.
- **A `STACKS_HOST_FALLBACK` environment variable** printed by
  `vitest.config.ts`: only `test` would print it, and in PowerShell it persists
  in the session's shell.
- **A named `mutation` athanor command**: when this was decided it could run only
  a fixed scope. athanor 0.6.0 can pass one arguments and copy its files out;
  nothing here uses that yet.
- **A CPU cap for mutation alone**: this repo sets one `cpus` for every command,
  and the recipe passes `--concurrency 4` to match it.

## How this was decided

- **2026-12-28** — The linter is Oxlint, and the limits given as athanor 0.1.0's
  are described as this repo's choices, since 0.6.0 lifted them (STACKS-67).
- **2027-01-01** — An agent's run no longer falls back to the host after exit
  124, 125 or 137. The refusal named the comment as the way out, and the pact's
  hook now refuses that run whatever its reason (STACKS-90).
