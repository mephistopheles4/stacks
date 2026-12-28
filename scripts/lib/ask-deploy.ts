/**
 * What `pnpm deploy:ask` decides, with no process, file or network in it, so each
 * decision can be tested (docs/spec/ask-the-library/04-claims.md, C18 and C42).
 */

export interface AskFlags {
  readonly dryRun: boolean;
  readonly aiOff: boolean;
  readonly aiOn: boolean;
  readonly anyBranch: boolean;
  /** `--gateway <id>`: deploy against a test gateway, to see its spend limit stop the Worker. */
  readonly gateway?: string;
}

const GATEWAY_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** `default` creates itself with logging on and no limit; `stacks-ask` is the real one. */
export const NOT_A_TEST_GATEWAY: ReadonlySet<string> = new Set(['default', 'stacks-ask']);

/** The four flags and `--gateway <id>`. Anything else is a refusal, never ignored. */
export function parseAskArgs(argv: readonly string[]): AskFlags | { readonly refusal: string } {
  let dryRun = false;
  let aiOff = false;
  let aiOn = false;
  let anyBranch = false;
  let gateway: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--ai-off') aiOff = true;
    else if (arg === '--ai-on') aiOn = true;
    else if (arg === '--any-branch') anyBranch = true;
    else if (arg === '--gateway') {
      gateway = argv[(i += 1)];
      if (gateway === undefined || !GATEWAY_ID.test(gateway) || NOT_A_TEST_GATEWAY.has(gateway)) {
        return {
          refusal: '--gateway needs a gateway id of lower-case letters, digits and hyphens',
        };
      }
    } else return { refusal: `unknown argument ${String(arg)}` };
  }
  if (aiOff && aiOn) return { refusal: '--ai-off and --ai-on contradict each other' };
  return { dryRun, aiOff, aiOn, anyBranch, ...(gateway !== undefined && { gateway }) };
}

/** The live value of `ASK_AI_ENABLED`: a string, `none` before any deploy, `unreadable` otherwise. */
export type LiveAi = string;

/** Finds the `ASK_AI_ENABLED` binding anywhere in a `cf workers versions get` answer. */
export function liveAiValue(view: unknown): LiveAi {
  const found: unknown[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (typeof node === 'object' && node !== null) {
      const o = node as Record<string, unknown>;
      if (o['name'] === 'ASK_AI_ENABLED') found.push(o['text'] ?? o['value']);
      Object.values(o).forEach(walk);
    }
  };
  walk(view);
  const value = found.find((v): v is string => typeof v === 'string');
  return value ?? 'unreadable';
}

export interface AiDecision {
  /** The `ASK_AI_ENABLED` this deploy will carry, when it sets one. */
  readonly value?: 'true' | 'false';
  readonly refusal?: string;
}

/**
 * `--ai-off` deploys with AI off and no commit. A plain deploy reads the live
 * value first and refuses to turn AI back on without `--ai-on`, so a later deploy
 * cannot undo the switch by surprise. A value that cannot be read refuses too: a
 * check that cannot run counts as a refusal.
 */
export function decideAi(flags: AskFlags, live: LiveAi): AiDecision {
  if (flags.aiOff) return { value: 'false' };
  if (flags.aiOn) return { value: 'true' };
  if (live === 'none') return {};
  if (live === 'unreadable') {
    return {
      refusal:
        'could not read the live ASK_AI_ENABLED, so this cannot tell whether AI was switched off. ' +
        'Pass --ai-on to deploy with AI on, or --ai-off to deploy with it off.',
    };
  }
  if (live !== 'true') {
    return {
      refusal:
        `AI is switched off on the live Worker (ASK_AI_ENABLED is "${live}"). ` +
        'A plain deploy would turn it back on; pass --ai-on to do that on purpose.',
    };
  }
  return {};
}

/** Each bundle that holds a vault location in any slash form, plain or escaped, for the check C42 names. */
export function bundleLeaks(
  bundles: ReadonlyMap<string, string>,
  vaults: readonly string[],
): string[] {
  const forms = vaults
    .filter((v) => v.length >= 4)
    .flatMap((v) => {
      const back = v.replaceAll('/', '\\');
      return [v, v.replaceAll('\\', '/'), back].flatMap((f) => [f, f.replaceAll('\\', '\\\\')]);
    });
  return [...bundles]
    .filter(([, text]) => forms.some((f) => text.includes(f)))
    .map(([file]) => `${file} holds the vault path`);
}

/**
 * Why the built Worker's observability would sample or keep Cloudflare's per-request records, or
 * nothing when it does neither (C42). Read from the `worker.config.json` that `cf build` writes,
 * so what is checked is what `cf deploy --prebuilt` uploads, never the source it came from.
 *
 * Every head sampling rate present must be the number 1, the top-level one must be there, and
 * invocation logs must be exactly `false`: a sampled log makes every count `pnpm ask:status`
 * prints wrong, and nothing would show it.
 */
export function observabilityProblems(built: unknown): string[] {
  const o = (built as { observability?: unknown } | null)?.observability;
  if (typeof o !== 'object' || o === null) return ['the built Worker sets no observability'];
  const obs = o as {
    enabled?: unknown;
    headSamplingRate?: unknown;
    logs?: { headSamplingRate?: unknown; invocationLogs?: unknown } | null;
    traces?: { headSamplingRate?: unknown } | null;
  };
  const problems: string[] = [];
  if (obs.enabled !== true) problems.push('observability is not enabled');
  if (obs.headSamplingRate !== 1) problems.push('observability.headSamplingRate is not 1');
  for (const [where, rate] of [
    ['logs', obs.logs?.headSamplingRate],
    ['traces', obs.traces?.headSamplingRate],
  ] as const) {
    if (rate !== undefined && rate !== 1) {
      problems.push(`observability.${where}.headSamplingRate is not 1`);
    }
  }
  if (obs.logs?.invocationLogs !== false) {
    problems.push('observability.logs.invocationLogs is not false');
  }
  return problems;
}

/** The real gateway: the one `packages/ask/cloudflare.config.ts` falls back to. */
export const REAL_GATEWAY = 'stacks-ask';

/**
 * The environment names `packages/ask/cloudflare.config.ts` reads for one deploy, both always
 * set, so a value left in the shell under either name never reaches the build. The AI value is
 * the decided one, or else `true`: `decideAi` decides nothing only when the live Worker has AI on
 * or there is no live Worker, and the config's own fallback is `true`. The config refuses any
 * other shape.
 */
export function overrideEnv(decision: AiDecision, flags: AskFlags): Record<string, string> {
  return {
    STACKS_ASK_AI_ENABLED: decision.value ?? 'true',
    STACKS_ASK_GATEWAY_ID: flags.gateway ?? REAL_GATEWAY,
  };
}

/**
 * `env` with every name in `overrides` removed in any letter case, then the overrides added.
 * Windows reads environment names without case, so a `stacks_ask_gateway_id` left beside the
 * override could be the one the child reads.
 */
export function withOverrides(
  env: NodeJS.ProcessEnv,
  overrides: Readonly<Record<string, string>>,
): NodeJS.ProcessEnv {
  const names = new Set(Object.keys(overrides).map((name) => name.toUpperCase()));
  const kept = Object.entries(env).filter(([name]) => !names.has(name.toUpperCase()));
  return { ...Object.fromEntries(kept), ...overrides };
}

/** Cloudflare's published Turnstile test keys: 1x, 2x and 3x, then zeros, then two letters. */
const TURNSTILE_TEST_KEY = /^[123]x0{20}[A-Za-z]{2}$/;

/**
 * Why this Turnstile site key must not ship, or undefined when it may. An empty key makes a drawer
 * that answers every visitor with the unavailable message, and Cloudflare's test key makes one whose
 * token any client can earn.
 */
export function keyProblem(key: string): string | undefined {
  const trimmed = key.trim();
  if (trimmed === '') {
    return 'PUBLIC_TURNSTILE_SITE_KEY is empty, so the drawer would refuse every visitor';
  }
  if (TURNSTILE_TEST_KEY.test(trimmed)) {
    return "PUBLIC_TURNSTILE_SITE_KEY is Cloudflare's Turnstile test key, which any client can pass; set the production site key";
  }
  return undefined;
}

/** The same, read back from the built page: what is about to be uploaded, not what was meant. */
export function siteKeyProblem(html: string): string | undefined {
  const found = /data-site-key="([^"]*)"/.exec(html);
  // Astro leaves the attribute out when the variable is unset, so "no attribute" is "no key" too.
  if (found === null) {
    return 'the built page has no data-site-key: PUBLIC_TURNSTILE_SITE_KEY was not set when it was built, or the Ask the library panel is gone';
  }
  const problem = keyProblem(found[1] ?? '');
  return problem === undefined ? undefined : `the built page carries a bad site key: ${problem}`;
}
