/**
 * G29 — a documented link points at something that exists.
 *
 * This repo's documentation is a graph, not a pile: `AGENTS.md` routes a cold
 * session to five files, every ADR links back to `gates.md`, and `gates.md`
 * links out to the specs it scores. **Nothing checked that any of those links
 * resolved.** G19 asserts that spec paths named in scoreboard *rows* exist, and
 * that is the only link-shaped claim in the repo that could go red.
 *
 * Written for the split of `docs/progress.md` into `docs/log/`, which moves
 * ~1400 lines across 17 new files. That change is exactly the kind this repo
 * has no defence against: a link that silently stops resolving is a documented
 * claim that has quietly become false, which is the failure `docs/gates.md`
 * opens by describing.
 *
 * **Local links only — no network.** G21 forbids a test touching the internet,
 * so `http(s):` and `mailto:` targets are skipped rather than fetched. A link
 * checker that reached out would be both a G21 violation and flaky, and the
 * failure this gate exists for is a *moved file*, which is entirely local.
 *
 * **A guide also names files and commands without linking them**, and sessions
 * followed names that were gone. So a path in backticks, a `pnpm` name and a
 * claim's quoted test title are held to the tree too (the last three blocks).
 *
 * See docs/gates.md, row G29 (doc-links).
 */

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import GithubSlugger from 'github-slugger';
import { expectFound, readRepoFile, REPO_ROOT, trackedFiles } from './repo.ts';

/** One `[text](target)` occurrence, with enough context to name it in a failure. */
interface DocLink {
  /** The file the link was written in. */
  from: string;
  /** The raw target, fragment included. */
  target: string;
  line: number;
}

/**
 * Code blanked out — fenced blocks first, then inline spans — so a link written
 * *about* link syntax is not read as a claim about this repo.
 *
 * Both halves were earned, by a research note since deleted. It sketched a
 * `docs/log/…` tree inside a fence before those files existed, and described
 * the extraction this gate performs as ``` `](./x.md)` ```, in inline code. The
 * first version of this gate went red on it — correctly by its own rules and
 * wrongly in substance. Prose quoting a path is not a route to
 * it, and a gate that cannot tell the difference makes documenting itself an
 * error.
 *
 * Lines are preserved so a failure still reports the right number, the same
 * reason `codeOf` in `gates/repo.ts` blanks rather than deletes.
 */
function withoutCode(source: string): string {
  return withoutFences(source).replace(/(`+)[^\n]*?\1/g, (match) => match.replace(/[^\n]/g, ' '));
}

/**
 * Fenced blocks blanked and inline code left alone — the half of `withoutCode`
 * that heading extraction needs. A `# comment` inside a shell fence is not a
 * heading, but a heading's own code span is part of its anchor.
 *
 * A fence is CommonMark's, not a regex's: three or more backticks or tildes,
 * indented or not, closed only by a run of the same character at least as
 * long with nothing after it. So `~~~` fences, and a ```` fence quoting a
 * shorter one, and a ```` ```text ```` line inside a block are all read the way
 * GitHub reads them. An unclosed fence runs to the end of the document.
 */
function withoutFences(source: string): string {
  let open: { char: string; length: number } | undefined;

  return source
    .split('\n')
    .map((line) => {
      const fence = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
      const run = fence?.[1] ?? '';
      const rest = fence?.[2] ?? '';

      if (open === undefined) {
        // A backtick opener's info string may not contain a backtick.
        if (fence && !(run.startsWith('`') && rest.includes('`'))) {
          open = { char: run.charAt(0), length: run.length };
          return ' '.repeat(line.length);
        }
        return line;
      }

      if (fence && run.startsWith(open.char) && run.length >= open.length && rest.trim() === '') {
        open = undefined;
      }
      return ' '.repeat(line.length);
    })
    .join('\n');
}

/**
 * Every local markdown link and image in the tracked `.md` files.
 *
 * Deliberately *not* a Markdown parser. It reads inline `](target)` links,
 * which is the only link form this repo actually uses — checked by counting:
 * there are no reference-style definitions and no autolinks to local files.
 * The honest limit is that a form nobody writes here is a form this does not
 * see, which is why the count is asserted below.
 *
 * A bare `#fragment` is not here: it names no file, so it is
 * `sameDocumentLinks`'s, and the two halves below never see each other's.
 */
function docLinks(): DocLink[] {
  return trackedMarkdown().flatMap(({ path, source }) =>
    linksIn(path, source).filter((link) => !link.target.startsWith('#')),
  );
}

/**
 * Every `[text](#fragment)` in the tracked `.md` files — a link to a heading
 * in the file it is written in.
 *
 * These were skipped outright for as long as `anchorsOf` disagreed with GitHub
 * (#361): checked against a wrong slug, a red link steers its author to an
 * anchor that is dead on the site. Once the slug was GitHub's own, the skip was
 * the only thing between a renamed heading and its dead in-page links (#365).
 */
function sameDocumentLinks(): DocLink[] {
  return trackedMarkdown().flatMap(({ path, source }) =>
    linksIn(path, source).filter((link) => link.target.startsWith('#')),
  );
}

function trackedMarkdown(): { path: string; source: string }[] {
  return trackedFiles()
    .filter((file) => file.endsWith('.md'))
    .map((path) => ({ path, source: readRepoFile(path) }));
}

/** Every non-network `](target)` in one document, code blanked first. */
function linksIn(from: string, source: string): DocLink[] {
  const found: DocLink[] = [];

  withoutCode(source)
    .split('\n')
    .forEach((text, index) => {
      for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = match[1];
        if (target === undefined) continue;
        if (/^(https?:|mailto:)/i.test(target)) continue; // schemes are case-insensitive
        found.push({ from, target, line: index + 1 });
      }
    });

  return found;
}

/**
 * `decodeURIComponent`, except a malformed escape such as `%zz` comes back
 * undecoded instead of throwing. Thrown, it aborts the whole assertion and the
 * report of every other broken link with it; returned raw, it names no heading
 * and no file, so it lands in the report like any other dead link.
 */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Whether a fragment names one of `source`'s headings. */
function hasAnchor(source: string, fragment: string): boolean {
  return anchorsOf(source).includes(decoded(fragment).toLowerCase());
}

/** The same-document links in `source` whose fragment names none of its own headings. */
function deadSameDocumentLinks(from: string, source: string): DocLink[] {
  return linksIn(from, source).filter(
    (link) => link.target.startsWith('#') && !hasAnchor(source, link.target.slice(1)),
  );
}

/** The repo-relative path a link resolves to, fragment stripped. */
function resolveTarget(link: DocLink): string {
  const [pathPart = ''] = link.target.split('#');
  const base = dirname(join(REPO_ROOT, link.from));
  return resolve(base, decoded(pathPart));
}

/**
 * Every heading's GitHub anchor, in document order, repeats suffixed `-1`, `-2`.
 *
 * The slug is `github-slugger`'s, not an imitation of it. The hand-kept version
 * this replaced collapsed runs of spaces, trimmed, and stripped `_` as if it
 * were emphasis, and disagreed with GitHub on 228 of the repo's 1241 headings
 * (#361). It carried a comment saying a disagreement could only ever be a
 * *false red*. **A disagreement has no direction**: the author of a red link
 * writes the anchor this gate accepts, and that anchor is dead on GitHub. So
 * every divergence was a false green one edit later, steered there by the red.
 *
 * What stays ours is the step before the slug — turning Markdown into the text
 * GitHub renders: a link keeps its text, and a code span loses its backticks
 * but keeps its content, underscores included. Emphasis markers need no step:
 * the slugger drops `*` with the rest of the punctuation, and keeps `_` — which
 * is safe only because MD049 and MD050 (`pnpm lint:md`) forbid `_` as emphasis
 * here. `## The _floor_ word` is `#the-floor-word` on GitHub and not here.
 */
function anchorsOf(source: string): string[] {
  const slugger = new GithubSlugger();

  return [...withoutFences(source).matchAll(/^#{1,6} +(.+?)\s*$/gm)].map((match) =>
    slugger.slug(
      (match[1] ?? '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links keep their text
        .replace(/`/g, ''),
    ),
  );
}

describe('G29 — a heading slugs the way GitHub slugs it', () => {
  // Each case was a false green before #361: the gate accepted the anchor on
  // the right, GitHub renders the one on the left, and a link written to turn
  // this gate green was a dead link on the site it is read on.
  it.each([
    ['### Incremental runs — fast, and not a score', 'incremental-runs--fast-and-not-a-score'],
    ['## What outranks `shelf_order`', 'what-outranks-shelf_order'],
    // ⚠ is dropped, but its variation selector U+FE0F is a mark and survives,
    // so the anchor opens with it and then the hyphen the space became.
    ['## ⚠️ The word is *durable*', '\uFE0F-the-word-is-durable'],
    ['## Invariants → [gates](docs/gates.md)', 'invariants--gates'],
  ])('%s → #%s', (heading, anchor) => {
    expect([...anchorsOf(heading)]).toEqual([anchor]);
  });

  // A heading GitHub renders as code is not an anchor. Each block below hides a
  // `## Hidden` that the column-0 backtick-only fence match read as a heading.
  it.each([
    ['a tilde fence', '~~~\n## Hidden\n~~~'],
    ['a longer fence around a shorter run', '````md\n```\n## Hidden\n```\n````'],
    ['an info string, which never closes', '```\n```text\n## Hidden\n```'],
    ['an unclosed fence, which runs to the end', '```\n## Hidden'],
  ])('ignores a heading inside %s', (_, source) => {
    expect(anchorsOf(`## Shown\n\n${source}`)).toEqual(['shown']);
  });

  it('suffixes a repeated heading the way GitHub does', () => {
    expect([...anchorsOf('## Notes\n\n## Notes\n\n## Notes')]).toEqual([
      'notes',
      'notes-1',
      'notes-2',
    ]);
  });
});

describe('G29 — every documented link resolves', () => {
  it('finds enough links to be checking anything', () => {
    // The vacuity guard. A regex that stops matching returns an empty set, and
    // an empty set trivially satisfies "every link resolves" — the defect
    // docs/gates.md logs under G14, G19 and G22.
    //
    // The floor sits just under the real count rather than at a round number an
    // order of magnitude below it: left far below, most of the corpus could
    // stop being checked without anything going red, which is the same vacuity
    // this assertion exists to prevent, one level up. So it is raised as the
    // corpus grows. It is a floor and not an exact count on purpose —
    // docs/gates.md records what happened to the prose that tried to carry the
    // exact numbers.
    expectFound(docLinks(), 'local links in tracked Markdown', 500);
  });

  it('points every link at a file that exists', () => {
    const broken = docLinks()
      .filter((link) => !existsSync(resolveTarget(link)))
      .map((link) => `${link.from}:${link.line} → ${link.target}`);

    expect(
      broken,
      'links whose target does not exist. A document that links to a moved file ' +
        `reads as a route and is a dead end:\n  ${broken.join('\n  ')}`,
    ).toEqual([]);
  });

  it('points every fragment at a heading that exists', () => {
    // This half was written against an empty corpus and proven by mutation
    // alone: for a while no link in the repo carried a fragment at all. The
    // future it was written for arrived — `docs/commands.md` and `docs/gates.md`
    // link into the part documents under `docs/spec/` by anchor, and `AGENTS.md`
    // routes into `issue-tracker.md` the same way — so it is now exercised by
    // real links as well as by mutation.
    //
    // Which is exactly why it needs the floor the file-existence half already
    // has. "Every fragment resolves" is trivially true of no fragments, so a
    // corpus that quietly went back to zero — or an extraction that stopped
    // seeing `#` — would read as green. The floor sits under the real count,
    // and it moves up and never down.
    const fragments = expectFound(
      docLinks().filter((link) => link.target.includes('#')),
      'fragment-carrying local links',
      40,
    );

    const broken = fragments
      .filter((link) => {
        const target = resolveTarget(link);
        if (!target.endsWith('.md') || !existsSync(target)) return false;
        return !hasAnchor(readFileSync(target, 'utf8'), link.target.split('#')[1] ?? '');
      })
      .map((link) => `${link.from}:${link.line} → ${link.target}`);

    expect(
      broken,
      `links whose #fragment names no heading in the target:\n  ${broken.join('\n  ')}`,
    ).toEqual([]);
  });

  it('refuses a same-document fragment that names none of its own headings', () => {
    // The planted red, kept. Each dead link here is one the corpus half below
    // would have to reject; each live one is one it must not. A fence is not a
    // heading, so its `#` line is no anchor to link to.
    const source = [
      '# Title',
      '## What outranks `shelf_order`',
      '```sh',
      '# not-a-heading',
      '```',
      '[live](#title) [live](#what-outranks-shelf_order) [live](#Title)',
      '[dead](#what-outranks-shelforder) [dead](#not-a-heading) [dead](#) [dead](#bad%zz)',
      '[elsewhere](other.md#nowhere) `[code](#nowhere)` [web](HTTPS://example.com/#nowhere)',
    ].join('\n');

    expect(deadSameDocumentLinks('x.md', source).map((link) => link.target)).toEqual([
      '#what-outranks-shelforder',
      '#not-a-heading',
      '#',
      '#bad%zz',
    ]);
    // A network scheme in any case is skipped, never read as a repo path.
    expect(linksIn('x.md', source).map((link) => link.target)).not.toContain(
      'HTTPS://example.com/#nowhere',
    );
  });

  it('points every same-document fragment at a heading in its own file', () => {
    // Its own floor, for the reason the cross-file fragment half has one: a
    // corpus of zero same-document links is trivially all-live, and so is an
    // extraction that stopped seeing them. Just under the real count, and it
    // only ever moves up.
    expectFound(sameDocumentLinks(), 'same-document fragment links', 40);

    const broken = trackedMarkdown()
      .flatMap(({ path, source }) => deadSameDocumentLinks(path, source))
      .map((link) => `${link.from}:${link.line} → ${link.target}`);

    expect(
      broken,
      'same-document links whose #fragment names no heading in their own file. ' +
        `Each is dead on GitHub:\n  ${broken.join('\n  ')}`,
    ).toEqual([]);
  });
});

/** A name a guide states in code, and the line it is on. */
interface Named {
  name: string;
  line: number;
}

/**
 * Names a guide may state although git never has them, each with its reason. An
 * entry covers what is under it. One that no guide needs fails, so it cannot
 * outlive its reason and hide a dead name.
 */
const NEVER_COMMITTED: Readonly<Record<string, string>> = {
  'docs/blockers.md': 'written only when a gate has defeated three approaches',
  'fixtures/vault-50': 'generated by `pnpm fixtures:50`',
  'packages/ask/.cloudflare': "`cf`'s build output and local state",
  'packages/ask/.dev.vars': 'local secrets',
  'packages/ask/.env': 'local secrets',
  'packages/site/dist': 'the site build',
  'packages/site/node_modules': 'installed by pnpm',
};

/** pnpm's own commands that the guides use. Any other name must be a script or an installed tool. */
const PNPM_COMMANDS = ['add', 'audit', 'config', 'exec', 'install', 'run', 'update'];

/** The pages that say what holds now. Logs, decisions and the invented notes do not. */
function guides(): { path: string; source: string }[] {
  return trackedMarkdown().filter(
    ({ path }) => !/^docs\/(adr|log)\/|^fixtures\/vault\/|\.changelog\.md$/.test(path),
  );
}

/** Every tracked file and every folder that holds one. */
function trackedPaths(): Set<string> {
  const paths = new Set<string>();
  for (const file of trackedFiles()) {
    for (let path = file; path !== '.'; path = posix.dirname(path)) paths.add(path);
  }
  return paths;
}

/** Every match of `pattern`'s first group in the inline code, one span at a time. A span may wrap. */
function inCodeSpans(source: string, pattern: RegExp): Named[] {
  const prose = withoutFences(source);
  const spans = prose.matchAll(/(?<!`)(`+)(?!`)((?:(?!\n\s*\n)[\s\S])+?)(?<!`)\1(?!`)/g);
  return [...spans].flatMap((span) =>
    [...(span[2] ?? '').matchAll(pattern)].map((match) => ({
      name: match[1] ?? '',
      line: prose.slice(0, span.index + (span[1] ?? '').length + match.index).split('\n').length,
    })),
  );
}

/**
 * Paths in inline code that start at a top-level folder of this repo, or that
 * end in a source file's name, such as `covers/cover-keys.ts`. Anything else
 * with a slash (`origin/main`, `dist/`, a package) is not read: a trial of
 * every one gave mostly false alarms. Nor is a glob or a `<placeholder>`.
 */
function namedPaths(source: string, tracked: ReadonlySet<string>): Named[] {
  return inCodeSpans(
    source,
    /(?<!\S)(?:\.\/)?([\w@.[\]-]+(?:\/[\w@.[\]-]+)+)\/?(?:[:#]\S*)?(?!\S)/g,
  ).filter(
    ({ name }) =>
      !name.startsWith('../') &&
      !/^docs\/\d+-[\w-]+$/.test(name) && // a branch, `docs/<issue>-<slug>`
      (tracked.has(name.split('/')[0] ?? '') || /\.(ts|astro|py|md)$/.test(name)),
  );
}

/** The `NEVER_COMMITTED` entry that covers a path. */
function exemption(path: string): string | undefined {
  return Object.keys(NEVER_COMMITTED).find((key) => path === key || path.startsWith(`${key}/`));
}

/** Whether a path is tracked, whole or as the end of a longer one. */
function isTracked(path: string, tracked: ReadonlySet<string>): boolean {
  return tracked.has(path) || [...tracked].some((known) => known.endsWith(`/${path}`));
}

function deadPaths(source: string, tracked: ReadonlySet<string>): Named[] {
  return namedPaths(source, tracked).filter(
    ({ name }) => !isTracked(name, tracked) && exemption(name) === undefined,
  );
}

/** The entries of `NEVER_COMMITTED` that no named path needs. */
function unneededEntries(paths: readonly string[], tracked: ReadonlySet<string>): string[] {
  const needed = new Set(paths.filter((path) => !isTracked(path, tracked)).map(exemption));
  return Object.keys(NEVER_COMMITTED).filter((key) => !needed.has(key));
}

/** Each `pnpm <name>`, in inline code or a fence. One with a flag before the name is not read. */
function pnpmNames(source: string): Named[] {
  const pattern = /(?<![\w./-])pnpm\s+(?:run\s+)?([a-z][\w-]*(?::[\w-]+)*)(?![\w*]|:\*)/g;
  const prose = withoutFences(source).split('\n');
  const fenced = source
    .split('\n')
    .flatMap((text, index) =>
      text === prose[index]
        ? []
        : [...text.matchAll(pattern)].map((match) => ({ name: match[1] ?? '', line: index + 1 })),
    );
  return [...inCodeSpans(source, pattern), ...fenced];
}

function deadPnpmNames(source: string): Named[] {
  const manifest = JSON.parse(readRepoFile('package.json')) as Record<
    'scripts' | 'devDependencies',
    Record<string, string>
  >;
  const known = new Set([
    ...PNPM_COMMANDS,
    ...Object.keys(manifest.scripts),
    ...Object.keys(manifest.devDependencies), // `pnpm tsx` runs an installed tool
  ]);
  return pnpmNames(source).filter(({ name }) => !known.has(name));
}

/** `page:line → name`, for every guide. */
function inGuides(find: (source: string) => Named[]): string[] {
  return guides().flatMap(({ path, source }) =>
    find(source).map(({ name, line }) => `${path}:${line} → ${name}`),
  );
}

describe('G29 — a path or a command a guide names exists', () => {
  const tracked = trackedPaths();

  it('refuses a dead path, and leaves what is not a path of this repo', () => {
    const source = [
      'live `docs/gates.md:12`, `gates/`, `node scripts/deploy.ts --dry-run`, `covers/cover-keys.ts`',
      'not read `origin/main`, `dist/`, `@stacks/core`, `docs/adr/*.md`, `docs/67-a-branch`',
      '```',
      'docs/fenced.md',
      '```',
      'never committed `packages/site/dist/library.json`',
      'dead `docs/progress.md`, `node scripts/gone.ts --all`, `covers/gone.ts` and a wrapped `pnpm',
      'tsx scripts/wrapped.ts`',
    ].join('\n');

    expect(deadPaths(source, tracked)).toEqual([
      { name: 'docs/progress.md', line: 7 },
      { name: 'scripts/gone.ts', line: 7 },
      { name: 'covers/gone.ts', line: 7 },
      { name: 'scripts/wrapped.ts', line: 8 },
    ]);
  });

  it('refuses a dead pnpm name, in a sentence or in a fence', () => {
    const source = [
      'live `pnpm test`, `pnpm install`, `pnpm run build`, `pnpm tsx x.ts`, `pnpm --filter a gone`',
      'dead `pnpm smoke:render`, `pnpm run gone:too`, and not read `pnpm mutation:*`',
      '```sh',
      'pnpm gone && pnpm lint',
      '```',
    ].join('\n');

    expect(deadPnpmNames(source)).toEqual([
      { name: 'smoke:render', line: 2 },
      { name: 'gone:too', line: 2 },
      { name: 'gone', line: 4 },
    ]);
  });

  it('refuses a list entry that nothing needs', () => {
    const all = Object.keys(NEVER_COMMITTED);
    expect(unneededEntries(all, tracked)).toEqual([]);
    expect(unneededEntries(all.slice(1), tracked)).toEqual(all.slice(0, 1));
    // An entry that has since been committed is not needed either.
    expect(unneededEntries(all, new Set([...tracked, ...all.slice(0, 1)]))).toEqual(
      all.slice(0, 1),
    );
  });

  it('names no dead path in a guide', () => {
    const named = guides().flatMap(({ source }) => namedPaths(source, tracked));
    expectFound(named, 'paths in the guides', 500);

    const dead = inGuides((source) => deadPaths(source, tracked));
    expect(
      dead,
      'a guide names a file or folder that git does not have. Correct the name, or take the ' +
        'sentence out. If the file is new, `git add` it. If it is never committed, add it to ' +
        `NEVER_COMMITTED in gates/doc-links.test.ts with the reason:\n  ${dead.join('\n  ')}`,
    ).toEqual([]);
  });

  it('lists no never-committed path that the guides no longer need', () => {
    const named = guides().flatMap(({ source }) => namedPaths(source, tracked));
    const unneeded = unneededEntries(
      named.map(({ name }) => name),
      tracked,
    );
    expect(
      unneeded,
      'NEVER_COMMITTED in gates/doc-links.test.ts lists a path that no guide names any more, or ' +
        `that is committed now. Delete the entry:\n  ${unneeded.join('\n  ')}`,
    ).toEqual([]);
  });

  it('names no dead pnpm command in a guide', () => {
    expectFound(
      guides().flatMap(({ source }) => pnpmNames(source)),
      'pnpm names in the guides',
      250,
    );

    const dead = inGuides(deadPnpmNames);
    expect(
      dead,
      'a guide names a `pnpm` command that is no script in package.json, no installed tool and ' +
        'none of the pnpm commands listed. Name the command that replaced it, or take it out. If ' +
        "it is pnpm's own, add it to PNPM_COMMANDS in gates/doc-links.test.ts:\n  " +
        dead.join('\n  '),
    ).toEqual([]);
  });
});

/** Every title a claim quotes after its first link to a test file, and whether a linked file has it. */
function quotedTitles(
  source: string,
  read: (target: string) => string,
): (Named & { exists: boolean })[] {
  return source.split('\n').flatMap((text, index) => {
    const links = [...text.matchAll(/\]\(([^)\s#]+\.test\.ts)\)/g)];
    const tests = links
      .map((link) => read(link[1] ?? ''))
      .join('\n')
      .replace(/\\(['"`])/g, '$1');
    const quoted = links[0] === undefined ? '' : text.slice(links[0].index);
    return [...quoted.matchAll(/"([^"]+)"/g)].map(([, name = '']) => ({
      name,
      line: index + 1,
      exists: tests.includes(name),
    }));
  });
}

describe('G29 — a test title a claim quotes exists', () => {
  it('refuses a title that is in none of the linked files', () => {
    const claim = '**C1.** A "word", held by [`a`](a.test.ts), "keeps it" · "lost it".';
    expect(quotedTitles(claim, () => "it('keeps it', …)").filter(({ exists }) => !exists)).toEqual([
      { name: 'lost it', line: 1, exists: false },
    ]);
  });

  it('quotes no dead title in a claims page', () => {
    // A linked file that is gone holds no title, and is the link check's to name.
    const read = (path: string): string =>
      existsSync(join(REPO_ROOT, path)) ? readRepoFile(path) : '';
    const titles = guides()
      .filter(({ path }) => path.endsWith('/04-claims.md'))
      .flatMap(({ path, source }) =>
        quotedTitles(source, (target) => read(posix.join(posix.dirname(path), target))).map(
          (title) => ({ ...title, path }),
        ),
      );
    const dead = expectFound(titles, 'test titles quoted in the claims pages', 450)
      .filter(({ exists }) => !exists)
      .map(({ path, line, name }) => `${path}:${line} → "${name}"`);
    expect(
      dead,
      'a claim quotes a test title that is in none of the test files it links. Quote the title ' +
        `the test has now, or say the claim is held by no test:\n  ${dead.join('\n  ')}`,
    ).toEqual([]);
  });
});
