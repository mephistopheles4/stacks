import { rmSync, watch } from 'node:fs';
import { join } from 'node:path';
import { serveDist, type Served } from './serve-dist.ts';

/**
 * The built site, served to a phone and rebuilt, vault first, when something changes.
 *
 * Only the files of a finished build are served. Builds take turns between two
 * folders, so the one being served is never the one being written. A build that
 * fails, the vault's or the site's, takes the page down until one succeeds: the
 * change it missed may be a book made private.
 */
export interface PhoneViewOptions {
  /** Where the two builds go. Emptied at the start: an old build may hold a book since made private. */
  readonly folder: string;
  readonly host: string;
  readonly port: number;
  /** Builds the vault's public library where the site reads it, and rejects if that fails. */
  readonly buildVault: () => Promise<void>;
  /** Builds the site into `outDir`, and rejects if that fails. */
  readonly buildSite: (outDir: string) => Promise<void>;
  readonly log: (line: string) => void;
}

export interface PhoneView {
  readonly served: Served;
  /** Rebuilds, or once more after the build that is running. Settles when none is left. */
  readonly rebuild: () => Promise<void>;
}

export async function startPhoneView(options: PhoneViewOptions): Promise<PhoneView> {
  rmSync(options.folder, { recursive: true, force: true });

  const nothing = join(options.folder, 'nothing');
  let live = nothing;
  let builds = 0;
  let running: Promise<void> | undefined;
  let again = false;

  const served = await serveDist({
    // Read on every request, so a finished build is served from then on.
    get root() {
      return live;
    },
    host: options.host,
    port: options.port,
    headers: { 'Cache-Control': 'no-store' },
  });

  const run = async (): Promise<void> => {
    do {
      again = false;
      try {
        const next = join(options.folder, builds % 2 === 0 ? 'a' : 'b');
        await options.buildVault();
        await options.buildSite(next);
        live = next;
        builds += 1;
        options.log('built, reload the page on the phone');
      } catch (error) {
        live = nothing;
        options.log(`build failed, serving nothing until one succeeds: ${String(error)}`);
      }
    } while (again);
    running = undefined;
  };

  return {
    served,
    rebuild: () => {
      if (running === undefined) running = Promise.resolve().then(run);
      else again = true;
      return running;
    },
  };
}

/** How long the folders must be quiet before a rebuild. */
const QUIET_MS = 300;

/**
 * Calls `onChange` once `folders` have been quiet. Any change counts, one with no
 * name and a whole folder moved included: what it hides may be a book made private.
 */
export function watchFolders(folders: readonly string[], onChange: () => void): void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  for (const folder of folders) {
    watch(folder, { recursive: true }, (_event, name) => {
      if (isIgnored(name)) return;
      clearTimeout(timer);
      timer = setTimeout(onChange, QUIET_MS);
    });
  }
}

/**
 * `src/generated/` is rewritten by every build, so watching it would never stop.
 * The others are Obsidian's and git's own folders, which no build reads.
 */
export function isIgnored(name: string | null): boolean {
  if (name === null) return false;
  return /^generated(?:[\\/]|$)|(?:^|[\\/])\.(?:obsidian|trash|git)(?:[\\/]|$)/.test(name);
}
