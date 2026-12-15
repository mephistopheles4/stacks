/**
 * The site's Worker: static assets only, no code (STACKS-13). `pnpm deploy:site` uploads
 * `dist/` with `cf deploy ./dist` from this folder, and `preview:fixture` uploads the fixture
 * build with `cf previews deploy ./dist`.
 *
 * Its name and route come from the environment, through `scripts/lib/deploy-identity.ts`
 * (ADR-0238): `STACKS_SITE_WORKER` names it, and with `STACKS_ZONE` set it takes the route
 * `<SITE_URL's host>/*` on that zone; without one it has no route and serves on `workers.dev`.
 * Both scripts pass those names to `cf` checked, and `worker` is a function so that `cf`
 * commands that read only this file's settings never evaluate it.
 *
 * ⚠️ **A route, not a custom domain, on purpose.** The hostname's proxied DNS record still points
 * at the Pages project it moved from, and a route runs in front of whatever that record names, so
 * the first deploy takes the traffic with no gap and deleting the route hands it straight back.
 * A custom domain would need the Pages domain and its record deleted first. The Ask Worker's two
 * exact routes on this host are more specific than `/*`, so they keep `/api/chat`
 * (developers.cloudflare.com/workers/configuration/routing/routes/, "the most specific route
 * pattern wins").
 */
import { defineConfig, triggers } from 'cf/config';
import { identityFromProcess, orThrow, siteRoutes } from '../../scripts/lib/deploy-identity.ts';

export default defineConfig({
  worker: () => {
    const identity = orThrow(identityFromProcess());
    const routes = orThrow(siteRoutes(identity));
    return {
      name: identity.siteWorker,
      compatibilityDate: '2026-06-01',
      assets: {
        // Every unknown path answers with the shelf's index.html and a 200, which is what Pages
        // did for a site with no 404.html; the health check (infra/main.tf) relies on it.
        notFoundHandling: 'single-page-application',
      },
      triggers: routes.map((route) => triggers.fetch(route)),
      // On workers.dev exactly when there is no route, which is also cf's own default.
      workersDev: routes.length === 0,
      // The owner's choice (STACKS-13): previews at version URLs. ⚠️ Every version uploaded keeps
      // its own URL until previews are turned off, as every Pages deployment kept its own address.
      previewUrls: true,
    };
  },
});
