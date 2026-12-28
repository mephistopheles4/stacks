# The invariants get gates, and the gates get a scoreboard

Every invariant in `AGENTS.md` is scored in [`docs/gates.md`](../gates.md): either a named test can go red on it, or it is visibly not gated. A rule nothing can fail on is a comment, and a gate never *observed* failing is not yet a gate.

Gate code lives in `gates/` because it belongs to no package — it reads `AGENTS.md`, `.env.example` and the source tree itself. Two habits make the difference between a gate and a decoration: every gate asserts its own extraction found something, and every structural allowlist reverse-asserts so a stale entry fails.

## How this was decided

*Carried verbatim from the Decision Log this repository kept from July 2026, newest last.*

- **2026-07-31** — **Verified the gate can actually fail** before trusting it: a deliberately broken assertion turns `pnpm test` red (exit 1) and the `&&` chain in `pnpm build` stops on failure. A gate never observed failing is not yet a gate.

- **2026-07-31** — **The invariants get gates, and the gates get a scoreboard** — [`docs/gates.md`](../gates.md). A pre-publication review found six documented rules had quietly stopped being true with nothing going red, including a Decision Log entry below that is false in one of its two call paths. The rule this project already had — *"a gate never observed failing is not yet a gate"* — now applies to the invariants themselves, not just to phase gates.

- **2026-07-31** — **`gates/` holds rules about the shape of the tree**, separate from each package's own tests, because they belong to no package — they read CLAUDE.md, `.env.example` and the source tree itself. In the typecheck include, so gate code is checked like everything else.

- **2026-07-31** — **Every gate asserts its own extraction found something.** A gate built on a regex reports an empty set when the format it parses changes, and every "each of these is documented" check passes trivially over an empty set. `expectFound` in `gates/repo.ts` is the guard, and it is why a reworded CLAUDE.md section fails loudly instead of going quietly green.

- **2026-07-31** — **Structural allowlists must fail when they go stale.** `gates/adapter-boundary.test.ts` and `gates/cover-path.test.ts` both reverse-assert: every allowlisted file must still exist *and* still need its exemption. Without that a list only ever grows, and the easiest way to fix a red sweep becomes adding a line to it.

- **2026-12-28** — The rules are in `AGENTS.md` now ([ADR-0056](0056-the-constitution-is-agents-md.md)), and a rule may be scored as not gated, so the opening says both (STACKS-67).
