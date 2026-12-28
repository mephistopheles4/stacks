/**
 * G9 — `.env.example` ↔ `process.env`.
 *
 * A variable the code needs and nobody knows to set is a deploy-only failure:
 * it works on the machine where it happens to be exported and nowhere else.
 * The reverse — a documented variable nothing reads — is the same drift facing
 * the other way, and it sends whoever reads the file hunting for a setting that
 * does nothing.
 *
 * See docs/gates.md, row G9 (env-contract).
 */

import { describe, expect, it } from 'vitest';
import { codeOf, extractAll, expectFound, filesUnder, readRepoFile } from './repo.ts';

/** `process.env['KEY']` and `process.env.KEY`. Dynamic `process.env[key]` — the
 *  `.env` loader's own indirection — has no literal to capture, so it is
 *  naturally excluded rather than needing a special case. */
const ENV_READ = /process\.env(?:\[['"]([A-Z][A-Z0-9_]*)['"]\]|\.([A-Z][A-Z0-9_]*)\b)/;

/** `KEY=` at the start of a line, or commented out as `# KEY=`. A commented
 *  declaration still documents the variable; prose comments do not match. */
const EXAMPLE_DECLARATION = /^[ \t]*#?[ \t]*([A-Z][A-Z0-9_]*)[ \t]*=/m;

/**
 * Variables supplied by the platform, not by this project's `.env`.
 *
 * `GITHUB_SHA` and `GITHUB_EVENT_NAME` are set by GitHub Actions on every run
 * and read by `scripts/commit-metrics.ts` for the commit subject on the
 * `metrics` branch. Documenting them in `.env.example` would be worse than
 * silent: that file is what a contributor copies to `.env` and fills in, and
 * these two are **never** set by hand — a value there would be a stale commit
 * message pretending to name a commit. Both are absent locally, which is why
 * the script falls back to `local` and `manual` rather than to `undefined`.
 */
const PROVIDED_BY_PLATFORM = new Set([
  'CI',
  'NODE_ENV',
  'GITHUB_SHA',
  'GITHUB_EVENT_NAME',
  // `PR_TITLE`, `PR_BODY` and `PR_AUTHOR` join them for G55 (`pr-conventions`),
  // on the same argument and one step further out: they are the `conventions`
  // job's own `env:` block, carrying `github.event.pull_request.*` into
  // `scripts/check-pr.ts` as **data rather than as shell**, which is the whole
  // point of that job. There is no value a contributor could put in `.env` that
  // would be anything but a fiction about somebody's pull request.
  'PR_TITLE',
  'PR_BODY',
  'PR_AUTHOR',
  // `GITHUB_TOKEN` is the `audit` job's `env:` block carrying `github.token` into
  // `scripts/check-ignored-advisories.ts` (G63). A token in `.env` would be a
  // credential in the file a contributor copies and fills in; the script
  // runs without one locally, at GitHub's 60-requests-an-hour anonymous limit.
  'GITHUB_TOKEN',
]);

function keysReadInCode(): string[] {
  const sources = [...filesUnder('packages', ['.ts']), ...filesUnder('scripts', ['.ts'])].filter(
    (path) => !path.endsWith('.test.ts'),
  );
  expectFound(sources, 'source files to scan', 20);

  const keys = new Set<string>();
  for (const path of sources) {
    const contents = readRepoFile(path);
    // Two alternations, so pull both capture groups.
    for (const match of contents.matchAll(new RegExp(ENV_READ.source, 'g'))) {
      const key = match[1] ?? match[2];
      if (key !== undefined && !PROVIDED_BY_PLATFORM.has(key)) keys.add(key);
    }
  }
  return [...keys].sort();
}

function keysDocumented(): string[] {
  return extractAll(readRepoFile('.env.example'), EXAMPLE_DECLARATION);
}

describe('G9 — env contract', () => {
  it('extracts a plausible number of keys from both sides', () => {
    // Without this the gate green-washes: if either pattern stopped matching,
    // "every key read is documented" would hold over an empty set.
    expectFound(keysReadInCode(), 'environment variables read in code', 2);
    expectFound(keysDocumented(), 'environment variables documented in .env.example', 2);
  });

  it('documents every environment variable the code reads', () => {
    const documented = new Set(keysDocumented());
    const undocumented = keysReadInCode().filter((key) => !documented.has(key));

    expect(
      undocumented,
      `read by the code but absent from .env.example: ${undocumented.join(', ')}`,
    ).toEqual([]);
  });

  it('reads every environment variable .env.example documents', () => {
    const read = new Set(keysReadInCode());
    const unread = keysDocumented().filter((key) => !read.has(key));

    expect(unread, `documented in .env.example but read nowhere: ${unread.join(', ')}`).toEqual([]);
  });

  it('pins STACKS_VAULT, so a rename cannot pass quietly', () => {
    // The one variable every command falls back to. Named explicitly because
    // both checks above are set comparisons: renaming it on both sides at once
    // would keep them equal and silently break every existing .env.
    expect(keysDocumented()).toContain('STACKS_VAULT');
    expect(keysReadInCode()).toContain('STACKS_VAULT');
  });
});

/**
 * The BrowserStack key rules (ADR-0165), held in the entries that must carry them.
 * The decisions are tested in `scripts/lib/browserstack-key.test.ts`; what no unit test can see is
 * an entry that stopped calling them, so these read the entries' code.
 */
describe('G9 — the BrowserStack key stays out of the root .env and out of cf', () => {
  /**
   * The scripts that may take the key: the launcher, the device check CI runs, and
   * the swipe check run by hand. Another one is a decision, so it is added here by hand.
   */
  const KEY_READERS = [
    'scripts/browserstack-local.ts',
    'scripts/check-devices.ts',
    'scripts/ios-swipe-check.ts',
  ];

  /** Where the shared readers are defined, so the two that name them without taking the key. */
  const SHARED_READERS = [
    'scripts/lib/browserstack-driver.ts',
    'scripts/lib/browserstack-local.ts',
  ];

  /** Naming a `BROWSERSTACK_` variable on `process.env`. */
  const FROM_ENV = [
    /process\.env(?:\?\.)?\[\s*['"`]BROWSERSTACK_/,
    /process\.env\??\.BROWSERSTACK_/,
    /\{[^{}]*\bBROWSERSTACK_[^{}]*\}\s*=\s*process\.env\b/,
  ];

  /** Calling a shared reader: of an environment, of the saved file, or of that file's text. */
  const THROUGH_READER = /\b(?:readKey(?:File)?|parseCredentials)\s*\(/;

  const namesKeyOnEnv = (code: string): boolean => FROM_ENV.some((form) => form.test(code));
  const takesKey = (code: string): boolean => namesKeyOnEnv(code) || THROUGH_READER.test(code);

  const entries = [
    'scripts/deploy.ts',
    'scripts/deploy-ask.ts',
    'scripts/preview-fixture.ts',
    'scripts/browserstack-local.ts',
    'scripts/turnstile.ts',
    'scripts/evals-ask.ts',
    'scripts/ask-status.ts',
  ];

  it.each(entries)('%s refuses a root .env that names a BROWSERSTACK_ variable', (entry) => {
    const code = codeOf(entry);
    expect(code).toContain('browserstackRootRefusalsOnDisk()');
    expect(code).toMatch(
      /if \(keyInRootEnv\.length > 0\) (\{\n\s+console\.error[\s\S]*?process\.exit\(1\)|fail\()/,
    );
  });

  it('hands cf an environment without one, through the one function every upload uses', () => {
    expect(codeOf('scripts/lib/upload.ts')).toContain('dropBrowserstack(shell)');
  });

  it('takes the key in the named scripts alone, and names its saved file in one reader', () => {
    expect(codeOf('scripts/browserstack-local.ts')).toContain(
      "process.env['BROWSERSTACK_ACCESS_KEY']",
    );
    const scripts = filesUnder('scripts', ['.ts']).filter((path) => !path.endsWith('.test.ts'));
    // The saved file has one path, outside the repository, in the shared reader and the swipe check.
    expect(scripts.filter((path) => codeOf(path).includes("'browserstack.env'")).sort()).toEqual([
      'scripts/ios-swipe-check.ts',
      'scripts/lib/browserstack-local.ts',
    ]);
    // Equal, not a subset: an entry that stopped taking the key leaves the list too.
    // The shared readers are excused for the calls they define, never for the environment.
    const readers = scripts.filter((path) =>
      (SHARED_READERS.includes(path) ? namesKeyOnEnv : takesKey)(codeOf(path)),
    );
    expect(readers.sort()).toEqual(KEY_READERS);
  });

  it.each([
    "const key = process.env['BROWSERSTACK_ACCESS_KEY'];",
    'const key = process.env["BROWSERSTACK_ACCESS_KEY"];',
    'const key = process.env.BROWSERSTACK_ACCESS_KEY;',
    'const { BROWSERSTACK_ACCESS_KEY } = process.env;',
    'const key = readKey(process.env);',
    'const key = readKeyFile();',
    'const key = parseCredentials(text);',
  ])('counts `%s` as taking the key', (line) => {
    expect(takesKey(line)).toBe(true);
  });

  it('does not count a script that drops the key or names it in a message', () => {
    expect(takesKey('run({ env: dropBrowserstack(process.env) });')).toBe(false);
    expect(takesKey("fail('BROWSERSTACK_ACCESS_KEY is not set');")).toBe(false);
  });
});
