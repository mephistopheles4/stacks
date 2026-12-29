/**
 * Asking the live origin what it is serving.
 *
 * Two surfaces share this and always did, without sharing any code: **B**, the
 * edge check `pnpm deploy:site` runs after an upload, and **D**, the same
 * question asked between deploys — which `pnpm trend:sync` folds in because it
 * needs the local `dist/` and so can only run on the owner's machine. Moving D
 * into CI dies on a fact rather than on a preference: the build stamp is
 * `sha256(index.html + library.json)` and `library.json` is built from the real
 * vault, which is not in the repo, **so CI can never compute the expected
 * stamp.** See docs/commands.md, "Surface D".
 *
 * ⚠️ **Four answers, not three, and the pair that matters is *refused* versus
 * *stale*.** A refusal is not an answer: Cloudflare's bot protection serves a
 * challenge *page* with a 403, and for a long time this code read the missing
 * stamp in it as *"serving a build with no stamp"* — indistinguishable, in the
 * output, from the real failure it exists to catch, and it recommended purging
 * a zone cache to fix a security setting that had nothing to do with caching.
 * [ADR-0027](../../docs/adr/0027-deploy-check-reports-refusal.md).
 *
 * ⚠️ **A refusal is not fixed by a request header, and that has been measured.**
 * Node's `fetch` was refused whatever user agent it sent, and so was a real
 * headless Chrome, while curl passed with any user agent but its own default —
 * so the decision is made on the client's fingerprint, not on anything a caller
 * controls. Looking browsery enough is not available; do not try it again.
 *
 * What this module deliberately does not own is **what to say about an answer**.
 * It returns a verdict; the deploy prints propagation advice, the sync writes a
 * row. One probe, two readers, and neither one's prose in the other's way.
 */

/** How the build a page carries is spelled, in both directions. */
const STAMP_META = /<meta name="stacks:build" content="([0-9a-f]+)">/;

/**
 * How long to give the edge before calling a different build stale.
 *
 * A deploy is not live the instant `cf` returns — the custom domain has to
 * reach the new deployment, and on Pages that took about a minute the once it
 * was measured. Checking immediately and reporting failure would cry wolf on
 * every single deploy, which is the fastest way to make a check ignored.
 */
export const PROPAGATION_ATTEMPTS = 7;
export const PROPAGATION_WAIT_MS = 15_000;

/** The build a page says it is, or `undefined` if it does not say. */
export function stampOf(page: string): string | undefined {
  return STAMP_META.exec(page)?.[1];
}

/** The tag a build injects, so the reader and the writer cannot drift apart. */
export function stampMeta(name: string): string {
  return `<meta name="stacks:build" content="${name}">`;
}

/**
 * The sources a page's CSP `<meta>` gives `connect-src`, hashes left out, or
 * `undefined` when the page states no policy or none for that directive.
 *
 * Read from the meta tag for the reason the stamp is: its content survives edge
 * transforms. `deploy:site` compares it with the shape it built, so a `current`
 * build whose live policy differs is caught (site-notices C26). The pattern is
 * `CSP_META`'s in `public-build.ts`, which this module does not import because
 * that one pulls in sharp.
 */
export function connectSrcOf(page: string): string[] | undefined {
  const policy = /<meta\s+http-equiv="content-security-policy"\s+content="([^"]*)"/i.exec(
    page,
  )?.[1];
  if (policy === undefined) return undefined;
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name?.toLowerCase() === 'connect-src') {
      return sources.filter((source) => source !== '' && !source.startsWith("'sha"));
    }
  }
  return undefined;
}

/**
 * Whether the live policy's `connect-src` is the shape the build made: the same
 * sources, in any order. `undefined` (no policy, or none for the directive) never
 * matches, because a live page that states no policy is not the build
 * (site-notices C26).
 */
export function connectSrcMatches(
  live: readonly string[] | undefined,
  built: readonly string[],
): boolean {
  return (
    live !== undefined &&
    live.length === built.length &&
    built.every((source) => live.includes(source))
  );
}

export type EdgeAnswer =
  | { kind: 'current'; serving: string; connectSrc?: string[] }
  | { kind: 'stale'; serving: string | undefined }
  | { kind: 'refused'; status: number }
  | { kind: 'unreachable' };

export interface ProbeOptions {
  attempts?: number;
  waitMs?: number;
  /** Called before each wait, so a two-minute check is not a silent one. */
  onRetry?: (message: string, attempt: number, attempts: number) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Which build the origin is actually serving.
 *
 * Asks the page, rather than inferring from bytes. Comparing whole HTML would
 * break the first time the zone enabled any edge transform, since those rewrite
 * markup and would then fail forever for a reason unconnected to deploying. A
 * meta tag's content survives all of them.
 *
 * ⚠️ **Every non-200 retries, a 403 included, and the refusal is reported only
 * after the last one.** The first version of this bailed at once on any 4xx, on
 * the reasoning that a rule will say the same thing five more times. Watched
 * through the owner allowing "definitely automated" traffic, identical requests
 * disagreed — 403 about one time in six for a few minutes, then never again.
 * Whether that was the setting propagating or mitigation being decided per
 * request was never established, and it does not need to be: a single refusal
 * is not evidence of a standing one.
 *
 * A request that cannot be made at all is the exception and returns at once.
 * Nothing answered, so there is nothing for a retry to catch up with.
 */
export async function probeBuild(
  origin: string,
  expected: string,
  options: ProbeOptions = {},
): Promise<EdgeAnswer> {
  const attempts = options.attempts ?? PROPAGATION_ATTEMPTS;
  const waitMs = options.waitMs ?? PROPAGATION_WAIT_MS;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const answer = await askOnce(origin, expected, attempt === attempts);
    if (answer.kind !== 'retry') return answer;

    options.onRetry?.(answer.message, attempt, attempts);
    await sleep(waitMs);
  }

  // Reached only when no attempt was allowed at all, so nothing was served.
  return { kind: 'stale', serving: undefined };
}

/** One request's verdict, or the reason it is worth asking again. */
type Attempt = EdgeAnswer | { kind: 'retry'; message: string };

/** One request to the origin. `last` turns what would be a retry into the answer. */
async function askOnce(origin: string, expected: string, last: boolean): Promise<Attempt> {
  let response: Response;
  try {
    // `no-store` so this measures the origin and not whatever this machine
    // fetched a minute ago. It says nothing about a visitor's cache, and
    // cannot: that is what the `_headers` revalidation is for.
    response = await fetch(`${origin}/`, { cache: 'no-store' });
  } catch {
    return { kind: 'unreachable' };
  }

  // Read the status before reading the body: a challenge page parses like
  // any other page and carries no stamp.
  if (!response.ok) {
    if (last) return { kind: 'refused', status: response.status };
    return { kind: 'retry', message: `origin answered HTTP ${String(response.status)}` };
  }

  const body = await response.text();
  const serving = stampOf(body);
  if (serving === expected) {
    const connectSrc = connectSrcOf(body);
    return connectSrc === undefined
      ? { kind: 'current', serving }
      : { kind: 'current', serving, connectSrc };
  }
  if (last) return { kind: 'stale', serving };

  return { kind: 'retry', message: `serving ${serving ?? 'an unstamped build'}, want ${expected}` };
}

/** A cover the origin serves with other bytes than the build's, and both sizes. */
export interface StaleCover {
  cover: string;
  served: number;
  built: number;
}

/**
 * One stale cover as a line, because both readers print the same one.
 *
 * The **advice** around it differs — a deploy sends you to purge a zone, a sync
 * does not — and that is the caller's. The finding itself is not: two copies of
 * this line are two chances for one of them to start saying something the
 * comparison does not measure.
 */
export function describeStaleCover(one: StaleCover): string {
  return one.served === one.built
    ? `${one.cover}: serving a different image of the same size, ${String(one.built)}B`
    : `${one.cover}: serving ${String(one.served)}B, built ${String(one.built)}B`;
}

/**
 * Every cover file a build ships for these books: the shelf's, and the larger
 * copy a held book shows. Both readers take their list from here.
 */
export function coverPaths(
  books: readonly { readonly cover?: string; readonly heldCover?: string }[],
): string[] {
  return books
    .flatMap((book) => [book.cover, book.heldCover])
    .filter((path): path is string => path !== undefined);
}

/** How long one cover may take before its download counts as broken. */
const COVER_TIMEOUT_MS = 30_000;

/** One cover as the origin serves it; `image` is absent when it is not one. */
async function download(url: string): Promise<{ status?: number; image?: Uint8Array }> {
  const response = await fetch(url, { signal: AbortSignal.timeout(COVER_TIMEOUT_MS) });
  // Same trap as the build probe: a challenge page is no cover, and comparing
  // it reads as a stale cache and sends you to purge a zone that was never the
  // problem.
  if (!response.ok) return { status: response.status };
  if (!response.headers.get('content-type')?.startsWith('image/')) return {};
  return { image: new Uint8Array(await response.arrayBuffer()) };
}

export interface CheckedCovers {
  kind: 'checked';
  checked: number;
  stale: StaleCover[];
  /**
   * Covers the origin answered with something that is not an image, so
   * there was nothing to compare. See `probeCovers`.
   */
  uncomparable: string[];
}

export type CoverAnswer =
  CheckedCovers | { kind: 'refused'; status: number } | { kind: 'unreachable' };

/**
 * Whether the origin's covers are this build's covers, byte for byte.
 *
 * ⚠️ **Every cover, never a sample.** Most covers are byte-identical between
 * builds — only the ones that changed can reveal a stale cache — so a sample of
 * five is very likely to land entirely on files that would match either way and
 * report a clean site that is not. That is not hypothetical: the first version
 * of this check sampled five and passed while the site was serving a previous
 * build.
 *
 * ⚠️ **It downloads each cover, because a `HEAD` is not told the size.** The
 * site Worker answers one without a `content-length`, even for a cover it has,
 * so the `HEAD` this used to send compared 0 of 71 covers on 2026-12-25. The
 * bytes also show a different image of the same size, which no size can.
 *
 * A download that breaks or stalls is asked for once more: one of a hundred
 * would otherwise throw away what the rest said.
 *
 * The build's bytes are passed in rather than read here, so this module never
 * touches the filesystem — which is what lets a spec exercise it in-process.
 *
 * ⚠️ **An answer that is not an image is a third outcome, not a stale cover.**
 * The site answers a path it does not have with the shelf's page and a 200, so
 * a cover that never reached the upload arrives as HTML. Calling that stale
 * sends you to purge a cache, and dropping it would let a missing cover pass,
 * so it is counted and named separately.
 */
export async function probeCovers(
  origin: string,
  built: ReadonlyMap<string, Uint8Array>,
): Promise<CoverAnswer> {
  let unreachable = false;
  let refused: number | undefined;

  const checks = await Promise.all(
    [...built].map(async ([cover, bytes]) => {
      try {
        const url = `${origin}/${cover}`;
        const { status, image } = await download(url).catch(() => download(url));
        if (status !== undefined) {
          refused = status;
          return undefined;
        }
        if (image === undefined) return cover;

        return Buffer.compare(image, bytes) === 0
          ? undefined
          : { cover, served: image.length, built: bytes.length };
      } catch {
        unreachable = true;
        return undefined;
      }
    }),
  );

  if (unreachable) return { kind: 'unreachable' };
  if (refused !== undefined) return { kind: 'refused', status: refused };

  return {
    kind: 'checked',
    checked: built.size,
    stale: checks.filter((entry): entry is StaleCover => typeof entry === 'object'),
    uncomparable: checks.filter((entry): entry is string => typeof entry === 'string'),
  };
}
