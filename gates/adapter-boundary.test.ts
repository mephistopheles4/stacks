/**
 * G1 — all vault access goes through the adapter (invariant 4).
 *
 * Nothing outside `packages/core/src/adapters/` may read or write vault files
 * directly. The invariant exists so that a second adapter stays possible: the
 * day someone writes a Logseq adapter, every path that touches a note has to be
 * behind the interface, or the new adapter is a lie and half the tool keeps
 * reading YAML off the disk.
 *
 * This gate is **green today**, and that is the point. Its whole value is
 * protecting code that does not exist yet — the invariant is easy to hold while
 * one person remembers it and impossible to hold once nobody does. Every other
 * row in docs/gates.md was written after a rule had already quietly broken;
 * this one is written before.
 *
 * Two halves, and the second is what stops the list rotting:
 *
 *   1. no unlisted file imports `fs`;
 *   2. every allowlist entry still resolves to a file that exists **and** still
 *      actually imports `fs`.
 *
 * Without (2) the allowlist only ever grows: a file gets refactored to go
 * through the adapter, its entry stays, and the permission it was granted sits
 * there waiting for the next file that happens to take the same path.
 *
 * Scope note: this scans `packages/` and `scripts/`. It does **not** scan
 * `gates/`, whose own tests build temp vaults with `node:fs/promises` on
 * purpose — G4 could not test the adapter without one. Widening the scan to
 * `gates/` would detonate on the gates themselves.
 *
 * See docs/gates.md, row G1 (adapter-boundary).
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expectFound, filesUnder, REPO_ROOT, readRepoFile } from './repo.ts';

/**
 * Any specifier resolving to Node's filesystem module, however it is reached:
 * `from 'node:fs'`, the un-prefixed `'fs'`, either `/promises` variant, a bare
 * side-effect `import`, a dynamic `import(...)` and a CJS `require(...)`.
 *
 * Anchoring to `from` at line start would have missed all but the first, and a
 * boundary this quiet is exactly the kind a rewrite slips through.
 */
const FS_IMPORT = /(?:from|import|require)\s*\(?\s*['"]((?:node:)?fs(?:\/promises)?)['"]/;

/** Where the adapter lives — the one place fs access is the whole job. */
const ADAPTER_DIR = 'packages/core/src/adapters/';

/**
 * Reviewed exceptions: files that touch the filesystem for something that is
 * *not* vault note access, plus the scripts, which exist to write files.
 *
 * Each line is a standing claim about that file. When the reverse-assert below
 * goes red on one, the honest fix is usually to delete the entry, not to
 * restore the import.
 */
const ALLOWED = [
  // Reads `.env` before anything else exists to read it through.
  'packages/cli/src/env.ts',
  // Writes `library.json` and reads it back — a build artifact, not a note.
  'packages/cli/src/index.ts',
  // Writes cover bytes into the directory `vault.coverDir()` names, so the
  // adapter still owns *where*; only the bytes land outside it.
  'packages/core/src/covers/cache-cover.ts',
  // STACKS-16. Reads and replaces cover files inside `vault.coverDir()`, keeps the old ones in a
  // folder below it with a JSON record of each swap for `--undo`, and fills a stage folder outside
  // the vault. Every note is read and written through the adapter.
  'packages/core/src/bigger-covers.ts',
  // The `.cache/` of API responses, so tests and rebuilds never re-hit a
  // provider. Nothing here is vault data.
  'packages/core/src/metadata/http.ts',
  // Stages the public folder for `astro build` to fold into `dist/`.
  'packages/core/src/publish.ts',
  // Loads captured API fixtures for the tests. Read-only, fixtures only.
  'packages/core/src/test-support.ts',
  // `fs.watch` *observes* the vault rather than reading a note: it learns that
  // a path changed and hands the path to the adapter, which does the reading.
  // The entry a reader is most likely to challenge, so: watching is not access.
  'packages/core/src/watch.ts',
  // Everything under scripts/ writes files for a living — fixtures, captured
  // API responses, screenshots, the public-build check. None of them parse a
  // note; the ones that need books shell out to the CLI or ask the adapter.
  'scripts/capture-api-fixtures.ts',
  // Sibling of the above, and the same permission for the same reason: it
  // writes one file into `fixtures/api/`. It calls `lookup()`, which is the
  // metadata layer and has never known what a vault is — the books it asks
  // about are a hardcoded list in `gates/recall-corpus.ts`, not notes it read.
  'scripts/capture-lookup-recall.ts',
  // `gate:public` builds through the CLI, and for the held tier's vacuity guard
  // it also lists the fixture books through `ObsidianAdapter` and reads their
  // covers' pixels from `coverDir()` — through the adapter, as `publish.ts`
  // does, and only ever the fixture vault.
  'scripts/check-public-build.ts',
  // Reads exactly one file — `.github/pull_request_template.md`, a repository
  // file whose path is a constant in the script — to derive the two questions a
  // pull request body may not drop. It opens nothing else and takes no path from
  // anywhere: the pull request's own strings arrive through the environment, as
  // data. It could not reach a vault if it tried. G55 (`pr-conventions`).
  'scripts/check-pr.ts',
  // Reads exactly one file — `pnpm-workspace.yaml`, at a path derived from
  // `REPO_ROOT` — to list the `ignoreGhsas` ids it must look up. It opens nothing
  // else and takes no path from anywhere; the advisory and npm answers arrive
  // over the network. It could not reach a vault if it tried. G63
  // (`ignore-fix-published`).
  'scripts/check-ignored-advisories.ts',
  // Deletes and reads one gitignored coverage report — `.coverage/`, written by
  // the Vitest run it just spawned. It never opens a note, and it could not
  // find a vault: the only paths it handles are the ones `git diff --cached`
  // named, which are repository files by construction.
  'scripts/crap.ts',
  // Reads the built `dist/` back to pre-flight it before uploading. Its `fs`
  // use is entirely on that folder: the real vault it shells out to the CLI
  // for, and the fixture vault it reads through `ObsidianAdapter` — which is
  // this invariant working rather than an exception to it. Nothing here parses
  // a note.
  'scripts/deploy.ts',
  // The Ask the library Worker's deploy: reads the config and the bundle `cf build`
  // wrote under `packages/ask/.cloudflare/output`, to refuse one that holds the
  // vault path. It never reads a note, and it is how a Worker that has
  // no access to the vault is checked for having none.
  'scripts/deploy-ask.ts',
  // The Turnstile widget script: reads the repository's package manifest and cf's manifest
  // (the pin check), the committed empty env file, and the names (never the values) in `.env`
  // files, to refuse a credential that would replace the owner's login. It never reads a note.
  'scripts/turnstile.ts',
  // `pnpm ask:status --record`: asks whether a day's record is already in `.trend/local/` and
  // writes one there, counts from Workers Logs and nothing else. It never reads a note.
  'scripts/ask-status.ts',
  // The Ask the library evals: reads a built public folder (`dist/`), the same
  // files the Worker fetches over HTTPS, and writes a transcript. The fixture
  // vault's titles, which it needs to refuse a library built from them, come
  // through `ObsidianAdapter`, like `deploy.ts`'s: it opens no note itself.
  'scripts/evals-ask.ts',
  // Reads a *built* folder — `dist/`, assembled by `astro build` — to answer
  // whether it is safe to publish. The two scripts above are its callers. It
  // has never seen a vault and could not find one: it is handed a directory and
  // does not know which vault produced it, which is the property that lets G20
  // point it at a synthetic folder in a temp directory.
  'scripts/lib/public-build.ts',
  // Walks a directory and returns the files in it. Shared by the two above; it
  // knows nothing about vaults, notes or builds, and the callers own what they
  // point it at.
  'scripts/lib/walk.ts',
  // Serves a *built* folder — `dist/`, and for G59 a staged library's
  // `library.json` and `covers/` over it — to a browser. It reads only paths
  // under the two folders its caller names, refuses any segment that could
  // climb out of them, and writes nothing. The library it may serve was
  // published by the CLI's public build; it never opens a note.
  'scripts/lib/serve-dist.ts',
  // Empties the one folder its caller names, where the phone view's builds go,
  // and watches the site's and core's source folders for file names. It opens
  // no file and never sees the vault's path; the bytes go through `serve-dist`.
  'scripts/lib/phone-view.ts',
  // Writes one probe document per Markdown rule into a fresh temp directory and
  // deletes it again, to measure what the installed markdownlint can actually
  // rewrite. Its only read of the tree is `.markdownlint.jsonc`, a fixed
  // filename at the repo root, copied in so the probes are measured under the
  // adopted rule set. `fixtures/` is excluded from the population it declares,
  // so it could not reach a note even by glob.
  'scripts/lib/markdown-lint.ts',
  'scripts/make-50-book-fixture.ts',
  'scripts/make-fixture-covers.ts',
  // Reads one file outside the repository, `~/.config/browserstack.env`, for the
  // owner's device-cloud credential, and writes nothing. The page it drives is
  // a fixture build or the live site, read through a browser; it never opens a
  // note and could not name a vault.
  'scripts/ios-swipe-check.ts',
  // Room T6 (ADR-0165). The device-cloud launcher and the fixture preview each build the *fixture*
  // site into a scratch folder under `artifacts/` and judge, serve or upload that folder alone;
  // none opens a note or a vault, and each refuses a build whose library is not the fixture's. The
  // key rule reads the root `.env` files by name to refuse a BrowserStack variable, never a value.
  'scripts/browserstack-local.ts',
  // #618. The device check reads a built fixture folder and the BrowserStack key (from its
  // environment, or the owner's credential file), writes five screenshots and a scratch folder,
  // and the build script copies and judges the fixture site. Neither opens a note or names a vault.
  'scripts/build-device-fixture.ts',
  'scripts/check-devices.ts',
  // STACKS-3. Downloads BrowserStack's Local binary into a scratch folder and checks who signed for
  // it. The one path it takes, `--out`, is where the checked program is copied to.
  'scripts/check-local-binary.ts',
  'scripts/lib/browserstack-key.ts',
  'scripts/lib/browserstack-local.ts',
  // STACKS-3. Writes a downloaded program, its checksum list and signature into a folder it is given.
  'scripts/lib/local-binary.ts',
  'scripts/lib/confinement-probe.ts',
  'scripts/lib/fixture-dist.ts',
  'scripts/preview-fixture.ts',
  // Rasterises the committed brand SVGs into the icon PNGs. Its inputs are two
  // files it names literally and its output is `packages/site/public/` — it
  // takes no path from anywhere and has no way to reach a vault.
  'scripts/make-icons.ts',
  // Crops the render gate's screenshot into the README's image. Its only input
  // is `artifacts/shelf.png`, which the gate renders from the *fixture* vault —
  // it checks that file exists and never looks at a vault at all.
  'scripts/make-readme-image.ts',
  // Reads the record files `emit-metrics.ts` and `mutation-scopes.ts` wrote
  // (`.prom` and `.jsonl`), copies the one it adds into a throwaway `--no-checkout`
  // git worktree, lists that worktree's files, and writes the previous record to a
  // path it is handed. Never opens the vault — it does not know what a book is;
  // `git` does all of its real work, through `lib/git.ts` and `lib/run.ts`.
  'scripts/commit-metrics.ts',
  // Writes one CI run's `.prom` record. The only thing it reads from disk is a
  // Stryker report, through `lib/mutation-score.ts`; the only thing it writes is
  // a file under `metrics/`, which is gitignored on main and lives on the orphan
  // `metrics` branch. It does not know what a book is.
  'scripts/emit-metrics.ts',
  // Reads the declared mutation scopes and the report a Stryker run wrote, and
  // tallies them. Neither is vault data and neither is a path it derives — one
  // is a fixed filename, the other is passed in. It writes nothing.
  'scripts/lib/mutation-score.ts',
  // Opens the repository's own TypeScript to sweep it for jscpd suppression
  // blocks, and reads back the JSON report jscpd wrote into a temp directory.
  // Every path is either a repo source file it was handed or one it made
  // itself; the root is a parameter, so it does not know which tree it was
  // pointed at, and it writes nothing outside `os.tmpdir()`.
  'scripts/lib/duplication.ts',
  // Runs Oxlint for the two complexity counters: it reads the source files it is
  // asked to count, and writes copies of the ones holding a disable directive to
  // a folder of its own under `os.tmpdir()`, which it removes.
  'scripts/lib/oxlint-report.ts',
  // Writes `jscpd.history.json`, one fixed filename at the repo root, and
  // nothing else: the one write `pnpm duplication:report --history` makes,
  // kept in its own module so the script itself stays under this gate. It holds
  // duplication counts from the repository's own git history and reads nothing.
  'scripts/lib/history-file.ts',
  // Reads `stryker.floors.json` — a fixed filename at the repo root — and opens
  // the mutated source files `scope-check.ts` just listed, to count disable
  // directives in them. Both are repo files, both paths are derived from the
  // scope declaration rather than from anything a book carries, and it writes
  // nothing: arming a floor is a hand edit, by rule.
  'scripts/lib/floors.ts',
  // Reads `renovations.json` — one fixed filename at the repo root, no path
  // derived from anything, and it writes nothing. The file records why a
  // counting stamp moved; appending to it is a hand edit, the way arming a floor
  // is. It does not know what a book is.
  'scripts/lib/renovations.ts',
  // Reads two files out of `node_modules` — Tweakpane's and its essentials
  // plugin's entry points, resolved by package name, never by a path from
  // anything a book carries — as text, and writes one gitignored stylesheet
  // under `packages/site/src/generated/`. It does not know what a book is.
  'scripts/lib/tuner-css-plugin.ts',
  // Reads `stryker.floors.json` and writes one line of it back — G56's remedy,
  // and the only writer of that file there has ever been. One fixed filename at
  // the repo root, no path derived from anything, and nothing below the field
  // it rewrites is touched. It does not know what a book is. ⚠️ **The rewrite
  // itself is `restampConfigHash` in `lib/floors.ts` above, which stays pure**:
  // that entry's *"it writes nothing"* is still true, and this is the file the
  // write moved into rather than a second one growing beside it.
  'scripts/stamp-floors.ts',
  // Imports the `.prom` records CI wrote into the local trend store, and writes
  // surface D's own row and the ratchet's asks beside them. The only
  // vault-derived thing it opens is
  // the *published* `dist/` — `index.html` for its build stamp and
  // `library.json` for what each cover weighs — which is the artifact, never the
  // vault. It does not know what a book is.
  'scripts/trend-sync.ts',
  // Reads `.trend/state.json` for the tip the last sync imported, which the deploy
  // check judges. The sync's own bookkeeping, not a note.
  'scripts/lib/metrics-record.ts',
  // Asks whether the local Stryker report exists before reading it, for the
  // ratchet's two readers — deploy and trend-sync. A test artifact, not a note.
  'scripts/lib/ratchet-inputs.ts',
  // Was here once and left: its filesystem access moved into
  // `lib/mutation-score.ts` with the arithmetic, and the rot-catcher below went
  // red on the spent permission — that was the gate working. It is back for one
  // reason: its `--survivors-write` mode creates a directory and writes one
  // `.jsonl` file into it, tonight's survivor record. It still reads a Stryker
  // report and one `package.json` through `lib/mutation-score.ts`, and its
  // `--survivors-line` mode reads tonight's record and the previous one at the
  // paths it is handed, the same way. The file it writes is gitignored on main
  // and lives on the orphan `survivors` branch. It does not know what a book is.
  'scripts/mutation-scopes.ts',
  // Checks whether a worktree's directory and the shared `.env` are there
  // before creating one. Never opens the vault — it does not know what a book
  // is; `git` and `pnpm` do all of its real work.
  'scripts/worktree.ts',
] as const;

/**
 * Every `.ts` this invariant governs: `packages/` and `scripts/`, minus the
 * adapters themselves and minus tests, which build temp vaults on disk because
 * that is the only honest way to test a thing that writes to disk.
 */
function governedFiles(): string[] {
  return [...filesUnder('packages', ['.ts']), ...filesUnder('scripts', ['.ts'])].filter(
    (path) => !path.endsWith('.test.ts') && !path.startsWith(ADAPTER_DIR),
  );
}

function importsFs(path: string): boolean {
  return FS_IMPORT.test(readRepoFile(path));
}

describe('G1 — adapter boundary', () => {
  it('scans a plausible number of files', () => {
    // A `filesUnder` that walked nothing would report zero offenders, and the
    // gate would go permanently green while checking nothing at all.
    expectFound(governedFiles(), 'source files governed by invariant 4', 20);
  });

  it('lets no unlisted file reach the filesystem directly', () => {
    const allowed = new Set<string>(ALLOWED);
    const offenders = governedFiles().filter((path) => !allowed.has(path) && importsFs(path));

    expect(
      offenders,
      'these import fs directly but are outside packages/core/src/adapters/ and off the ' +
        `reviewed allowlist: ${offenders.join(', ')}. Vault access belongs behind VaultAdapter ` +
        '(invariant 4); if the access genuinely is not vault data, add the file to ALLOWED ' +
        'with a one-line justification.',
    ).toEqual([]);
  });

  it('keeps every allowlist entry pointing at a file that exists', () => {
    const missing = ALLOWED.filter((path) => !existsSync(join(REPO_ROOT, path)));

    expect(
      missing,
      `allowlisted but no longer in the tree: ${missing.join(', ')}. Delete the entry — a ` +
        'permission granted to a file nobody can find is a permission waiting to be inherited ' +
        'by the next file that takes the same path.',
    ).toEqual([]);
  });

  it('keeps every allowlist entry on a file that still imports fs', () => {
    // The rot-catcher. Without it the list only grows: a file moves behind the
    // adapter, its exception survives the refactor, and the boundary quietly
    // has a hole in it that nobody granted.
    //
    // Two entries here — publish.ts and cli/src/index.ts — are under active
    // change elsewhere. If one of them stops importing fs, this going red is
    // the gate working: drop the line.
    const present = new Set(ALLOWED.filter((path) => existsSync(join(REPO_ROOT, path))));
    const stale = [...present].filter((path) => !importsFs(path));

    expect(
      stale,
      `allowlisted but no longer imports fs: ${stale.join(', ')}. The exception is spent; ` +
        'remove it rather than leaving the permission lying about.',
    ).toEqual([]);
  });

  it('still finds fs in the adapter itself, so the detector is not broken', () => {
    // Every assertion above is satisfied by a regex that matches nothing. This
    // is the one place fs access is certain, so it is the control.
    expect(importsFs('packages/core/src/adapters/obsidian-adapter.ts')).toBe(true);
  });
});
