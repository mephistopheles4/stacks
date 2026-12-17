// The Ask the library Worker, as `cf` deploys it. Owner-run through `pnpm deploy:ask`, never a
// bare `cf deploy`: only that script reads the live off switch (docs/commands.md). The secrets
// TURNSTILE_SECRET and VISITOR_KEY are set with `cf workers secrets update`, never here.
//
// Its name, routes and SITE_ORIGIN come from the environment, through
// `scripts/lib/deploy-identity.ts` (ADR-0238): `STACKS_ASK_WORKER`, `SITE_URL` and `STACKS_ZONE`,
// which deploy:ask checks and passes to `cf`. Without a zone there is no route to answer on, and
// the config refuses, as deploy:ask does first. `worker` is a function so that `cf` commands that
// read only this file's settings, such as `cf workers secrets update --worker`, never evaluate it.
import { bindings, defineConfig, exports, triggers } from 'cf/config';
import { askRoutes, identityFromProcess, orThrow } from '../../scripts/lib/deploy-identity.ts';

// What `deploy:ask` may change for one deploy, through its environment. Anything else in these
// two names is refused rather than shipped: a typo must not reach the Worker.
function deployOverride(name: string, shape: RegExp, fallback: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  if (!shape.test(value)) throw new Error(`${name} is not a value deploy:ask sets`);
  return value;
}
const aiEnabled = deployOverride('STACKS_ASK_AI_ENABLED', /^(?:true|false)$/, 'true');
const gatewayId = deployOverride(
  'STACKS_ASK_GATEWAY_ID',
  /^[a-z0-9][a-z0-9-]{0,63}$/,
  'stacks-ask',
);

export default defineConfig({
  worker: () => {
    const identity = orThrow(identityFromProcess());
    const routes = orThrow(askRoutes(identity));
    const name = identity.askWorker;
    return {
      name,
      entrypoint: './src/index.ts',
      compatibilityDate: '2026-06-01',

      // Exact paths, no wildcard: a query string, a trailing slash or another case falls through
      // to the site's Worker, which serves the shelf.
      triggers: [
        ...routes.map((route) => triggers.fetch(route)),
        triggers.scheduled({ schedule: '17 4 * * *' }),
      ],
      workersDev: false,
      previewUrls: false,

      env: {
        AI: bindings.ai(),
        // The library is read through the site Worker by name: a global fetch to its
        // own host would skip the route and reach the empty DNS origin (STACKS-13).
        SITE: bindings.worker({ worker: identity.siteWorker }),
        // Approximate by design; the Durable Object is the exact count.
        RATE: bindings.rateLimit({ namespace: '5320', simple: { limit: 5, period: 60 } }),
        VISITORS: bindings.durableObject({ worker: name, exportName: 'VisitorCounter' }),
        HEALTH: bindings.durableObject({ worker: name, exportName: 'HealthState' }),
        // askRoutes refuses without a host, so the origin is always there.
        SITE_ORIGIN: bindings.text(identity.origin ?? ''),
        ASK_GATEWAY_ID: bindings.text(gatewayId),
        ASK_AI_ENABLED: bindings.text(aiEnabled),
        TURNSTILE_SECRET: bindings.secret(),
        VISITOR_KEY: bindings.secret(),
      },

      // Replaces the `migrations` block (tag v1, new_sqlite_classes) the Worker was first deployed
      // with. Both classes are live, so both are declared, as SQLite: a live class left out fails
      // the deploy, and a Worker deployed with `exports` cannot go back to `migrations`.
      exports: {
        VisitorCounter: exports.durableObject({ storage: 'sqlite' }),
        HealthState: exports.durableObject({ storage: 'sqlite' }),
      },

      // ask-the-library C42: every line kept, so ask:status counts the day and not a sample of
      // it, and Cloudflare's own per-request records stay off. deploy:ask refuses anything else.
      observability: {
        enabled: true,
        headSamplingRate: 1,
        logs: { invocationLogs: false },
      },
    };
  },
});
