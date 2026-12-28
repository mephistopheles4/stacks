/**
 * Shared plumbing for the repo-level gates.
 *
 * These gates read the tree itself, so they need the repo root and a way to
 * walk it. Nothing here knows anything about books.
 */

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

/** Vitest runs from the repo root, so this is just the cwd — named for clarity. */
export const REPO_ROOT = resolve(process.cwd());

/** Directories a source sweep must never descend into. */
const SKIP = new Set(['node_modules', '.git', 'dist', '.astro', '.cache', 'artifacts']);

/**
 * Every file under `dir` matching one of `extensions`, as repo-relative POSIX
 * paths so assertions read the same on Windows and Linux.
 */
export function filesUnder(dir: string, extensions: readonly string[]): string[] {
  const root = join(REPO_ROOT, dir);
  const found: string[] = [];

  const walk = (current: string): void => {
    for (const entry of readdirSync(current)) {
      if (SKIP.has(entry) || entry.startsWith('.')) continue;
      const full = join(current, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (extensions.some((extension) => entry.endsWith(extension))) {
        found.push(relative(REPO_ROOT, full).split(sep).join('/'));
      }
    }
  };

  walk(root);
  return found.sort();
}

/**
 * Everything git is actually tracking, as repo-relative POSIX paths.
 *
 * Preferred over `filesUnder` when the question is "what is in this repo"
 * rather than "what is on this disk": it sees `.claude/skills/`, which
 * `filesUnder` skips along with every other dot-directory, and it cannot pick
 * up a stray untracked file and fail a gate on it.
 *
 * It lived in `gates/repo-hygiene.test.ts` until a second gate needed it — the
 * same move `codeOf` made below, and for the reason that produced G23.
 */
export function trackedFiles(): string[] {
  const out = execFileSync('git', ['ls-files'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 60_000,
  });
  return out.split('\n').filter((line) => line.length > 0);
}

/**
 * A tracked path whose bytes are not text, by extension.
 *
 * It lived in `gates/repo-hygiene.test.ts`, where G13 reads it, until G66
 * (`control-characters`) needed the other half: every tracked file this does
 * not match is read as text. So a binary with a new extension reddens both
 * rows, which is the direction to fail in.
 *
 * The 3D formats are here even where their bytes are text: most models a room is baked from are
 * `.gltf` files, which are JSON, and G13 must refuse one that was dropped into the tree.
 */
export const BINARY =
  /\.(png|jpe?g|gif|webp|avif|bmp|tiff?|ico|pdf|mp3|m4a|m4b|mp4|zip|wasm|glb|gltf|bin|obj|fbx|stl|step|stp|blend|ply|dae|3ds|3mf|usd[acz]?|ktx2)$/i;

/** Reads a repo-relative file. */
export function readRepoFile(path: string): string {
  return readFileSync(join(REPO_ROOT, path), 'utf8');
}

/**
 * The one file that carries the rules: the invariants, the contracts, the
 * commands. **Four gates read it** — G8, G14, G19 and G55 — and until #166 each
 * spelled the name as its own string literal. G37 is a caller and not a
 * reader: it reads `CLAUDE.md` and holds the import seam between
 * the two, naming this file only in its failure messages.
 *
 * **One name, because copies of a filename are G22/G23/G24's failure again**: a rule copied by hand drifts, and the copies are only visible
 * to someone who greps for every spelling at once. G24's carve-out — two
 * harnesses may each name the same value — does not apply here, because these
 * are tests in one harness reaching the same file for the same reason.
 *
 * It is `AGENTS.md` and not `CLAUDE.md` because nothing about the five
 * invariants is Claude-specific; `CLAUDE.md` imports this file so that Claude
 * Code, which reads only its own name, gets the same text. See
 * docs/adr/0056-the-constitution-is-agents-md.md.
 */
export const AGENTS_DOC = 'AGENTS.md';

/**
 * The body of a `## Heading` section, up to the next `## ` at the same level.
 *
 * **Throws when the heading is gone**, which is the whole point: three gates now
 * key off a Markdown heading, and a renamed one must fail loudly rather than
 * hand back nothing and let every assertion above it pass over an empty set.
 * That is `expectFound`'s argument applied to the extraction step before it.
 *
 * The section must have another `## ` heading after it. One that is last in its
 * file throws too, as if its heading were gone.
 */
export function markdownSection(source: string, heading: string, where: string): string {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = new RegExp(`^## ${escaped}[^\\n]*\\n([\\s\\S]*?)(?=\\n## )`, 'm').exec(source)?.[1];

  if (body === undefined) {
    throw new Error(
      `no "## ${heading}" section in ${where}. A gate reads it, so a renamed heading ` +
        'must fail here rather than reduce that gate to assertions over nothing.',
    );
  }
  return body;
}

/**
 * The cells of one Markdown table row.
 *
 * Splits on `|` and drops the empty edges a leading and trailing pipe produce —
 * *only* when they are actually empty. Blindly slicing both ends loses the last
 * real cell of a row written without a trailing pipe, which is legal Markdown
 * and renders identically, so a status column would be read from the wrong
 * place with nothing to show for it.
 */
export function tableCells(line: string): string[] {
  const parts = line.split('|').map((cell) => cell.trim());
  if (parts[0] === '') parts.shift();
  if (parts.at(-1) === '') parts.pop();
  return parts;
}

/**
 * Every match of a single-capture-group pattern, deduplicated and sorted.
 *
 * Gates built on extraction have a specific failure mode: a regex that stops
 * matching reports an empty set, and an empty set trivially satisfies "every
 * key found is documented". Callers must assert the count is non-zero — see
 * `expectFound`.
 */
export function extractAll(source: string, pattern: RegExp): string[] {
  const global = new RegExp(
    pattern.source,
    pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
  );
  const found = new Set<string>();
  for (const match of source.matchAll(global)) {
    if (match[1] !== undefined) found.add(match[1]);
  }
  return [...found].sort();
}

/** `source` with its comments blanked out: the rule `codeOf` reads a file through. */
export function blankComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g, (match) =>
    match.replace(/[^\n]/g, ' '),
  );
}

/**
 * A file with its comments blanked out, so a gate's assertions read code.
 *
 * `docs/gates.md` logs this defect three times, under G14, G19 and G22 — *a gate
 * that matches prose matches anything*. Any structural check phrased
 * permissively ("this file must mention X") is satisfied by a comment mentioning
 * X, which is the cheapest possible way to look compliant. Comments are replaced
 * with spaces rather than removed so every offset survives and a failure still
 * points at the right place.
 *
 * **`//` is not treated as a comment when a colon precedes it**, because
 * `https://covers.openlibrary.org/…` is a string this codebase is full of, and
 * blanking the rest of that line would hide real code from the sweep — the same
 * family of defect one level down: a regex deciding about text it does not
 * parse. This is still not a parser. It does not know a `//` inside a string
 * literal from one starting a comment, and the honest limit is that it handles
 * the two shapes that actually occur here: URLs, and comments.
 *
 * It lived in `gates/cover-candidates.test.ts` until a second gate needed it.
 * Two gates sharing one copy is the point of the issue that produced G23.
 */
export function codeOf(path: string): string {
  return blankComments(readRepoFile(path));
}

/**
 * A source split into sections, each running from one heading match to the next.
 *
 * `heading` must be a global pattern; every capture group it declares comes
 * back in `captures`, and `body` is the text between the end of that match and
 * the start of the following one — the last section running to end of file.
 *
 * **Returned as a list, never a map, and that is the whole reason it is
 * shared.** A map keyed on the first capture silently collapses a duplicate
 * heading, and *a file carrying two `## G26` sections* is precisely the
 * cardinality failure G41 exists to catch. A helper that made the duplicate
 * disappear would have to be worked around by its first caller.
 *
 * It lived in `gates/gate-register.test.ts` until `gates/action-pins.test.ts`
 * needed the same shape for a workflow's `jobs:` block. Two gates sharing one
 * copy is the point of the issue that produced G23, and the move `codeOf` and
 * `trackedFiles` each made before it.
 */
export function sectionsOf(
  source: string,
  heading: RegExp,
): { captures: (string | undefined)[]; body: string }[] {
  const starts = [...source.matchAll(heading)];

  return starts.map((match, index) => ({
    captures: match.slice(1),
    body: source.slice(
      match.index + match[0].length,
      index + 1 < starts.length ? starts[index + 1]!.index : source.length,
    ),
  }));
}

/**
 * The jobs of a GitHub Actions workflow, by name.
 *
 * Split on two-space-indented keys under `jobs:` so a clause about the `audit`
 * job is asserted against the `audit` job — G22's lesson, whose row "gated the
 * wrong half" by proving one thing and claiming another.
 *
 * **Here rather than in one spec because two specs read it.** `action-pins`
 * (G40, G42) owned it first; `markdown` (G48) needs the same question answered
 * about the `style` job, and a second parser of one file is the shape G10, G22,
 * G23, G24 and G25 all exist to refuse — two implementations agree until the
 * day the file changes, and then the gate that is wrong is the one nobody
 * re-read.
 *
 * `where` names the file in the throw, because the caller knows which workflow
 * it handed over and this function does not read one.
 */
export function jobsOf(source: string, where: string): Map<string, string> {
  const body = /^jobs:\n([\s\S]*)$/m.exec(source)?.[1];
  if (body === undefined) {
    throw new Error(
      `no \`jobs:\` block in ${where}. A gate reads it, so a restructured ` +
        'workflow must fail here rather than reduce every clause below to nothing.',
    );
  }

  return new Map(
    // A trailing comment or a quoted key is still a job; missing one would fold
    // it into the job above, where nothing asks about it.
    sectionsOf(body, /^ {2}["']?([\w-]+)["']?:[ \t]*(?:#.*)?$/gm).map((section) => [
      section.captures[0] ?? '',
      section.body,
    ]),
  );
}

/**
 * The job names whose `result` an aggregator job compares against `'success'`.
 *
 * A `needs:` entry with no `result` test is a dependency that reports nothing
 * when it is skipped — and a required check that never reports blocks a pull
 * request forever, which is a shape this repository has already paid for once.
 * So several gates ask this same question about `gates.yml`'s aggregator: G42
 * (`action-pins`) about `audit`, G48 (`markdown`) about `style`, G55
 * (`pr-conventions`) about `conventions`, and G40 (`action-pins`) about every
 * job at once, which is the only one that asks about `suite`.
 *
 * **Here rather than in one of them, because it was written out three times.**
 * `action-pins` had it as a named helper and the other two inlined a
 * byte-identical regular expression — two implementations of one question agree
 * until the file changes, and then the wrong one is the one nobody re-read.
 * That is what G10, G22, G23, G24 and G25 all exist to refuse, and it is the
 * move `codeOf`, `trackedFiles`, `sectionsOf` and `jobsOf` each made before it.
 */
export function aggregatorResultTests(aggregator: string): string[] {
  // A whole line, from `test` to `"success"`, because a comparison that cannot
  // refuse must not count: commented out, turned into an `echo`, or followed by
  // `|| true`, the step passes whatever the job's result, and an unanchored
  // match read all three as tested.
  return [
    ...aggregator.matchAll(
      /^[ \t]*test[ \t]+"\$\{\{[ \t]*needs\.([\w-]+)\.result[ \t]*\}\}"[ \t]*=[ \t]*"success"[ \t]*$/gm,
    ),
  ].map((match) => match[1] ?? '');
}

/**
 * Guards the green-washing case above: a gate that extracts nothing must fail
 * loudly, not pass vacuously.
 */
export function expectFound<T>(values: readonly T[], what: string, atLeast = 1): readonly T[] {
  if (values.length < atLeast) {
    throw new Error(
      `extraction found ${values.length} ${what} (expected at least ${atLeast}). ` +
        'The format being parsed has probably changed, which would make this gate pass vacuously.',
    );
  }
  return values;
}

/** Every image path a GLB's JSON chunk names, anywhere in it. */
export function imagesNamedBy(glb: Buffer): string[] {
  const jsonLength = glb.readUInt32LE(12);
  const json: unknown = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
  const found = new Set<string>();
  const visit = (v: unknown): void => {
    if (typeof v === 'string' && /\.(webp|jpg|png)$/i.test(v)) found.add(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(visit);
  };
  visit(json);
  return [...found].sort();
}

/** Where a room serves the KTX2 twin of one of its WebP textures. */
export const ktx2Of = (webp: string): string => `ktx-etc1s/${webp.replace(/\.webp$/i, '.ktx2')}`;

/**
 * Folders under `packages/site/public/rooms/` that are shared support and not a room: the KTX2
 * transcoder and its worker (ADR-0163). A room gate that walked the served folders would take
 * one for a room with no record, and G13 holds its wasm by filename and not on a `SOURCES.md`.
 */
export const ROOM_SUPPORT_FOLDERS: readonly string[] = ['basis'];

/**
 * Where a room's light pictures are served from: each switch's share of the baked light, one folder
 * a room (STACKS-59). Apart from `public/rooms/`, because the page fetches them only on the first use
 * of a switch and the room's own files stay as they were baked.
 */
export const ROOM_LIGHTS = 'packages/site/public/room-lights';

/** Every picture a room's `index.json` of light pictures names, as WebP. */
export function lightPicturesNamedBy(index: Buffer): string[] {
  const found = new Set<string>();
  const visit = (v: unknown): void => {
    if (typeof v === 'string') found.add(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(visit);
  };
  visit(JSON.parse(index.toString('utf8')));
  return [...found].sort();
}
