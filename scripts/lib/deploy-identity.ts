/**
 * Who a deploy is: the site's host, the Cloudflare zone it lives in, and the two Worker names
 * (ADR-0238). Read from four environment names, so a copy of this repository deploys as its owner
 * with no file edited:
 *
 * - `SITE_URL`, `https://<host>`: the site's address, and the Ask Worker's `SITE_ORIGIN`.
 * - `STACKS_ZONE`, the zone's name or id: with it, the site Worker gets the route `<host>/*` and
 *   the Ask Worker `<host>/api/chat` and `<host>/api/chat/health`, on that zone. Without it the
 *   site has no route and serves on `workers.dev`, and the Ask Worker cannot be deployed, since it
 *   answers on the site's own host.
 * - `STACKS_SITE_WORKER` and `STACKS_ASK_WORKER`, the Worker names, `stacks-site` and `stacks-ask`
 *   when unset.
 *
 * Both `cloudflare.config.ts` files and the scripts that spawn `cf` read it here, so the value a
 * script checks is the value the config deploys. A value of the wrong shape is refused with a
 * message, never passed on. Nothing here reads a file, spawns a process or imports anything:
 * `cf` loads the configs with Node's own type stripping, and this file comes with them.
 */

/** The four names, in the order the docs list them. */
export const IDENTITY_NAMES = [
  'SITE_URL',
  'STACKS_ZONE',
  'STACKS_SITE_WORKER',
  'STACKS_ASK_WORKER',
] as const;
export type IdentityName = (typeof IDENTITY_NAMES)[number];
export type IdentitySource = Readonly<Partial<Record<IdentityName, string | undefined>>>;

export const DEFAULT_SITE_WORKER = 'stacks-site';
export const DEFAULT_ASK_WORKER = 'stacks-ask';

export interface DeployIdentity {
  /** `https://<host>`, or undefined when `SITE_URL` is unset. */
  readonly origin: string | undefined;
  readonly host: string | undefined;
  /** The zone's name or id, set only when the host is routed through it. */
  readonly zone: string | undefined;
  readonly siteWorker: string;
  readonly askWorker: string;
}

/** One `triggers.fetch` route, in the shape `cf/config` takes. */
export interface Route {
  readonly pattern: string;
  readonly zone: string;
}

export interface Refusal {
  readonly refusal: string;
}

/** Why the site Worker cannot be built without `SITE_URL`. */
export const SITE_NEEDS_A_HOST =
  'SITE_URL is not set, so the site Worker has no host to route or to name: set SITE_URL (and ' +
  'STACKS_ZONE for a host of your own), or deploy with `pnpm deploy:site`, which reads `.env`';

/** Why the Ask Worker cannot be deployed without a zone. */
export const ASK_NEEDS_A_ZONE =
  'the Ask Worker answers on the site’s own host, at /api/chat, which takes a route on a ' +
  'Cloudflare zone. Set STACKS_ZONE to the zone SITE_URL’s host is in, or leave Ask out: the ' +
  'site alone deploys to workers.dev';

/** A Worker name: lower-case letters, digits and inner hyphens, at most 63 characters. */
const WORKER_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/** A zone id: 32 lower-case hexadecimal characters. */
const ZONE_ID = /^[0-9a-f]{32}$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
/** A top-level label is never all digits, which keeps an IPv4 address out. */
const TOP_LABEL = /^(?:[a-z][a-z0-9-]*|xn--[a-z0-9-]+)$/;

/** A lower-case DNS name of two labels or more, which a route pattern can carry. */
function isHostname(value: string): boolean {
  const labels = value.split('.');
  return (
    value.length <= 253 &&
    labels.length >= 2 &&
    labels.every((label) => LABEL.test(label)) &&
    TOP_LABEL.test(labels.at(-1) ?? '')
  );
}

/** An unset or empty value is absent; anything else is checked. */
function present(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value;
}

/** The host of a `SITE_URL` that is exactly `https://<host>` (a trailing `/` allowed). */
function hostOf(siteUrl: string): string | Refusal {
  const shape = `SITE_URL must be https://<host>, in lower case, with no path, port, query or credentials: ${siteUrl}`;
  let url: URL;
  try {
    url = new URL(siteUrl);
  } catch {
    return { refusal: `SITE_URL is not a valid URL: ${siteUrl}` };
  }
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    // The text itself, not only what `new URL` makes of it: the parser drops a trailing `?` or
    // `#`, deletes tabs and newlines, reads `\` as `/` and lower-cases the host, so a spelling it
    // rewrites would be checked as one host and handed on raw as another. Lower case only.
    !/^https:\/\/[a-z0-9.-]+\/?$/.test(siteUrl)
  ) {
    return { refusal: shape };
  }
  if (!isHostname(url.hostname)) {
    return { refusal: `SITE_URL's host is not a DNS name a route can carry: ${url.hostname}` };
  }
  return url.hostname;
}

function workerName(
  name: IdentityName,
  value: string | undefined,
  fallback: string,
): string | Refusal {
  const given = present(value);
  if (given === undefined) return fallback;
  if (!WORKER_NAME.test(given)) {
    return {
      refusal: `${name} is not a Worker name (lower-case letters, digits and inner hyphens, at most 63): ${given}`,
    };
  }
  return given;
}

/**
 * The deploy identity the four names describe, or why it cannot be one.
 *
 * Refused: a `SITE_URL` that is not exactly `https://<host>`; a `STACKS_ZONE` that is neither a
 * zone id nor a DNS name, or is set with no `SITE_URL`, or with a `workers.dev` host, or names a
 * zone the host is not in; a Worker name of the wrong shape, or the same name for both; and a
 * `workers.dev` host that is not the site Worker's own, `<site worker>.<subdomain>.workers.dev`.
 */
export function identityFrom(source: IdentitySource): DeployIdentity | Refusal {
  const siteWorker = workerName(
    'STACKS_SITE_WORKER',
    source.STACKS_SITE_WORKER,
    DEFAULT_SITE_WORKER,
  );
  if (typeof siteWorker !== 'string') return siteWorker;
  const askWorker = workerName('STACKS_ASK_WORKER', source.STACKS_ASK_WORKER, DEFAULT_ASK_WORKER);
  if (typeof askWorker !== 'string') return askWorker;
  if (siteWorker === askWorker) {
    return { refusal: `STACKS_SITE_WORKER and STACKS_ASK_WORKER are both ${siteWorker}` };
  }

  const siteUrl = present(source.SITE_URL);
  const host = siteUrl === undefined ? undefined : hostOf(siteUrl);
  if (typeof host === 'object') return host;

  const zone = present(source.STACKS_ZONE);
  const onWorkersDev = host !== undefined && host.endsWith('.workers.dev');
  if (zone !== undefined) {
    if (!ZONE_ID.test(zone) && !isHostname(zone)) {
      return {
        refusal: `STACKS_ZONE is neither a zone id (32 lower-case hex characters) nor a zone name: ${zone}`,
      };
    }
    if (host === undefined) {
      return { refusal: 'STACKS_ZONE is set but SITE_URL is not: the route is <host>/*' };
    }
    if (onWorkersDev) {
      return {
        refusal: `SITE_URL is a workers.dev address, which takes no zone: unset STACKS_ZONE (${zone})`,
      };
    }
    if (!ZONE_ID.test(zone) && host !== zone && !host.endsWith(`.${zone}`)) {
      return { refusal: `SITE_URL's host ${host} is not in the zone ${zone}` };
    }
  } else if (onWorkersDev) {
    const labels = host.split('.');
    if (labels.length !== 4 || labels[0] !== siteWorker) {
      return {
        refusal:
          `SITE_URL ${host} is not the site Worker's workers.dev address, ` +
          `${siteWorker}.<subdomain>.workers.dev`,
      };
    }
  }

  return {
    origin: host === undefined ? undefined : `https://${host}`,
    host,
    zone,
    siteWorker,
    askWorker,
  };
}

/** The four names as this process's environment holds them, read nowhere else. */
export function identityFromProcess(): DeployIdentity | Refusal {
  return identityFrom({
    SITE_URL: process.env['SITE_URL'],
    STACKS_ZONE: process.env['STACKS_ZONE'],
    STACKS_SITE_WORKER: process.env['STACKS_SITE_WORKER'],
    STACKS_ASK_WORKER: process.env['STACKS_ASK_WORKER'],
  });
}

/**
 * The site Worker's route: `<host>/*` on the zone, or none, which serves it on `workers.dev`.
 *
 * A host of your own with no zone is refused rather than given no route: deployed like that, the
 * Worker would land on `workers.dev` and the hostname would go on serving whatever answered it
 * before, with nothing said. One missing `.env` line must stop the deploy, not move the site.
 */
export function siteRoutes(identity: DeployIdentity): Route[] | Refusal {
  const { host, zone } = identity;
  // No host is refused like a host with no zone: a bare `cf deploy` from `packages/site` sees no
  // `.env` of ours, and deployed routeless it would put the shelf on a second public address.
  if (host === undefined) return { refusal: SITE_NEEDS_A_HOST };
  if (zone === undefined) {
    if (host.endsWith('.workers.dev')) return [];
    return {
      refusal:
        `SITE_URL ${host} is not a workers.dev address, so it needs STACKS_ZONE: the zone it ` +
        `is in, for the route ${host}/*`,
    };
  }
  return [{ pattern: `${host}/*`, zone }];
}

/**
 * The Ask Worker's two exact routes on the site's host, or a refusal when there is no zone.
 * Exact paths, no wildcard, so they are more specific than the site's `<host>/*` and win.
 */
export function askRoutes(identity: DeployIdentity): Route[] | Refusal {
  const { host, zone } = identity;
  if (host === undefined || zone === undefined) return { refusal: ASK_NEEDS_A_ZONE };
  return [
    { pattern: `${host}/api/chat`, zone },
    { pattern: `${host}/api/chat/health`, zone },
  ];
}

/**
 * The four names as a `cf` child's environment must carry them: every one set, an absent value
 * as the empty string, so a value left in the shell never reaches the config in place of the
 * checked one. `SITE_URL` goes as the normalised origin.
 */
export function identityEnv(identity: DeployIdentity): Record<IdentityName, string> {
  return {
    SITE_URL: identity.origin ?? '',
    STACKS_ZONE: identity.zone ?? '',
    STACKS_SITE_WORKER: identity.siteWorker,
    STACKS_ASK_WORKER: identity.askWorker,
  };
}

/** The value, or a thrown error carrying the refusal: for the configs, which cannot print one. */
export function orThrow<T extends object>(result: T | Refusal): T {
  if ('refusal' in result) throw new Error(result.refusal);
  return result;
}
