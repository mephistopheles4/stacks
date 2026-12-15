/**
 * The site's Worker: static assets only, no code (STACKS-13). `pnpm deploy:site` uploads
 * `dist/` with `cf deploy ./dist` from this folder, and `preview:fixture` uploads the fixture
 * build with `cf previews deploy ./dist`.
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

export default defineConfig({
  worker: {
    name: 'stacks-site',
    compatibilityDate: '2026-06-01',
    assets: {
      // Every unknown path answers with the shelf's index.html and a 200, which is what Pages did
      // for a site with no 404.html; the health check (infra/main.tf) relies on it.
      notFoundHandling: 'single-page-application',
    },
    triggers: [triggers.fetch({ pattern: 'stacks.aymandiab.com/*', zone: 'aymandiab.com' })],
    workersDev: false,
    // The owner's choice (STACKS-13): previews at version URLs. ⚠️ Every version uploaded keeps
    // its own URL until previews are turned off, as every Pages deployment kept its own address.
    previewUrls: true,
  },
});
