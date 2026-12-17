import type { Env } from './env.ts';
import { handleChat } from './handler.ts';
import { handleHealth, runDailyTest } from './health.ts';
import { createLibrarySource, type LibrarySource } from './library.ts';

export { HealthState } from './health.ts';
export { VisitorCounter } from './visitor.ts';

/** One source per isolate: its caches expire on their own. */
let held: { readonly origin: string; readonly source: LibrarySource } | undefined;

/**
 * The library is read through the `SITE` service binding, never the global `fetch`.
 * A global fetch to the site's own host skips the site Worker's route and goes to the
 * DNS origin, which has nothing behind it, so every question failed `refused-data`
 * after the move off Pages (STACKS-13). The URL keeps the site's origin, and the
 * binding chooses the Worker.
 */
export function sourceFor(env: Env): LibrarySource {
  if (held?.origin !== env.SITE_ORIGIN) {
    const site = env.SITE;
    const viaSite = ((input: string, init?: RequestInit) =>
      site.fetch(input, init)) as typeof fetch;
    held = { origin: env.SITE_ORIGIN, source: createLibrarySource(env.SITE_ORIGIN, viaSite) };
  }
  return held.source;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // The routes are exact, so only the bare paths arrive. Anything else is no route.
    const { pathname } = new URL(request.url);
    if (pathname === '/api/chat') return handleChat(request, env, { source: sourceFor(env) });
    if (pathname === '/api/chat/health') return handleHealth(request, env);
    return new Response(null, { status: 404 });
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    await runDailyTest(env, sourceFor(env));
  },
};
