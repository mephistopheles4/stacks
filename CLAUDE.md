# CLAUDE.md — Stacks, for Claude Code

@AGENTS.md

## Claude Code

**When compacting this conversation, always preserve:** the task and its issue,
the exact check commands and their last output, what waits for the owner, the
no-copyrighted-material rule on fixtures, and any decision still owed to
`docs/adr/`.

[`.claude/settings.json`](.claude/settings.json) holds the `PreToolUse` hook that
runs [`scripts/agent-test-guard.ts`](scripts/agent-test-guard.ts) before every
Bash and PowerShell call. ⚠️ **It is not optional**: it arrives with the checkout
and runs in every session, as husky's hooks arrive with `pnpm install`
([ADR-0083](docs/adr/0083-hooks-arrive-with-pnpm-install.md)), and like them it
gates nothing. The rule it enforces is in `AGENTS.md`, beside athanor; what it
refuses and why is in
[`docs/commands.md`](docs/commands.md#the-agent-guard--scriptsagent-test-guardts).
