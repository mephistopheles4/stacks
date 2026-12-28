# CI: one required check named `gates`, on `pull_request`

A single required check named `gates` passes only when the workflow's other jobs do: `suite` (a matrix, on Node 24 alone, [ADR-0110](0110-node-24-is-the-floor.md)), `audit`, `style`, `conventions` and `mutation-dry-run`. CodeQL is a second merge rule, outside this workflow ([ADR-0043](0043-codeql-is-a-second-required-gate.md)). The workflow is never path-filtered, and it runs on `pull_request`, never `pull_request_target`.

Requiring each job by name would mean editing the branch ruleset every time a job or the matrix changes, and a required check that never reports blocks the pull request forever — which is also why a skipped workflow is unacceptable. Fork pull requests must not see repository secrets, and nothing in the gate needs one.

**Every push to `main` keeps its own verdict from this workflow.** A pull request's newer run cancels its older one. A push to `main` gets a concurrency group keyed on its commit and is never cancelled. Turning `cancel-in-progress` off would not be enough: GitHub cancels a *pending* run when another arrives in the same group.

## How this was decided

*Carried from the Decision Log this repository kept from July 2026, newest last. The entry of 2026-12-28 says what has changed in them.*

- **2026-07-31** — **One required check, named `gates`, aggregating a `suite` matrix.** Requiring `suite (22)` and `suite (24)` by name would mean editing the branch ruleset every time the matrix changes, and a required check that never reports blocks the pull request forever. The aggregator keeps one stable name. For the same reason the workflow is **never path-filtered**: a skipped required workflow reports nothing, which is indistinguishable from a check that has not run yet.

- **2026-07-31** — **`verifyDepsBeforeRun: warn`, not `false`.** pnpm 11 defaults it to `install`, which makes `pnpm test` try to reinstall first and then abort with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY` in any shell without a TTY — every agent shell, every CI runner. `false` would have silenced the staleness diagnostic too; `warn` keeps it. It reported a genuine out-of-sync tree the moment it was switched on.

- **2026-07-31** — **`pull_request`, never `pull_request_target`.** Fork pull requests must not see repository secrets. Nothing in the gate needs one: the suite makes no live call through `fetch`, which G21 (`no-live-network`) replaces for every test.

- **2026-12-28** — The rule on runs of `main` came here from ADR-0108, which is deleted. The aggregator's jobs and CodeQL are named, the Node 22 entry is gone, and the last entry's reason now names G21, because an injected `HttpGet` alone never kept a test off the network (STACKS-67).
