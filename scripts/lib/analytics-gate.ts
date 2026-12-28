/**
 * What the gates share about analytics, as pure functions: what a gate's build
 * child may inherit, and whether a gate's script asks for it (site-notices C25).
 */
import { PRODUCTION_HOST } from '../../packages/site/src/analytics/events.ts';
import { SWITCH_VARIABLE } from '../../packages/site/src/analytics/switch.ts';

/**
 * The environment a gate hands its build child.
 *
 * `runShell` inherits `process.env`, so a `PUBLIC_PLAUSIBLE_DOMAIN` set where
 * `deploy:site` runs would otherwise reach a gate's build and turn it into an
 * on build. The gates check the shape they were asked to, so the variable is
 * removed, and `analyticsOn` is the one way in: it sets the variable to the
 * production host for the child it is given and nothing else.
 */
export function gateBuildEnv(parent: NodeJS.ProcessEnv, analyticsOn = false): NodeJS.ProcessEnv {
  const { [SWITCH_VARIABLE]: _removed, ...rest } = parent;
  return analyticsOn ? { ...rest, [SWITCH_VARIABLE]: PRODUCTION_HOST } : rest;
}

/**
 * The text of every call to `opener` in `source` (its parenthesised arguments)
 * that does not contain `marker`. Used to hold `check-public-build.ts` to
 * stripping the switch from the builds it starts: that script runs on import, so
 * a test cannot call it, and reads its source instead.
 */
export function callsMissing(source: string, opener: string, marker: string): string[] {
  const missing: string[] = [];
  let from = source.indexOf(opener);
  while (from !== -1) {
    let depth = 1;
    let at = from + opener.length;
    while (at < source.length && depth > 0) {
      const ch = source[at];
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      at += 1;
    }
    const call = source.slice(from, at);
    if (!call.includes(marker)) missing.push(call);
    from = source.indexOf(opener, at);
  }
  return missing;
}
