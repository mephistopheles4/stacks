/**
 * G14 — the documented commands are the commands that exist.
 *
 * CLAUDE.md's Commands block — the file was called that until #166 — listed
 * five scripts and none of the CLI's six subcommands, having been written when
 * both were true and never revisited.
 * `enrich`, `order`, `build --watch` and `dev:watch` all shipped without
 * reaching it, so the first thing a cold session read about how to run this
 * project was wrong about half of it.
 *
 * Both directions, because the two failures are different: an undocumented
 * command is invisible, and a documented one that no longer exists sends
 * whoever trusted the file chasing something that was deleted.
 *
 * See docs/gates.md, row G14 (commands).
 */

import { describe, expect, it } from 'vitest';
import {
  AGENTS_DOC,
  codeOf,
  extractAll,
  expectFound,
  markdownSection,
  readRepoFile,
} from './repo.ts';

/**
 * `.command('add')` in the CLI's commander setup — **in either quote form**.
 *
 * It read one quote character until #252, which made this gate an accidental
 * quote checker with an unreachable remedy: `.command("add")` extracted nothing
 * and the red said the extraction found 0 CLI subcommands, naming neither the
 * quote nor the line. Widened rather than flipped, and both forms are planted
 * below — the seven live calls are single-quoted, so a flip would be as green
 * here as a widen and blind to all of them.
 */
const CLI_COMMAND = /\.command\(\s*['"]([a-z][a-z-]*)['"]/;

// package.json is read with JSON.parse rather than a regex. The first attempt
// matched `^\s{4}"name":` and duly collected every devDependency, because they
// sit at the same indentation — a reminder that "extract with a pattern" is the
// right tool for prose and the wrong one for a file with a parser.

/**
 * Scripts that exist for another script to call, not for a person to run.
 *
 * `stacks` is the CLI entry point itself — documented as `pnpm stacks <cmd>`
 * rather than by name, because running it bare only prints help.
 */
const NOT_FOR_HUMANS = new Set<string>([]);

function documentedCommandsSection(): string {
  return markdownSection(readRepoFile(AGENTS_DOC), 'Commands', AGENTS_DOC);
}

/**
 * The body of the section's one fenced block in `language`.
 *
 * The lists are read out of their fences, never out of the prose below them,
 * which names most of these commands again.
 */
function commandList(language: 'sh' | 'text'): string {
  const blocks = [
    ...documentedCommandsSection().matchAll(
      new RegExp(`^\`\`\`${language}\\n([\\s\\S]*?)^\`\`\`$`, 'gm'),
    ),
  ];
  if (blocks.length !== 1) {
    throw new Error(
      `${String(blocks.length)} \`${language}\` blocks under Commands in ${AGENTS_DOC}, expected 1`,
    );
  }
  return blocks[0]?.[1] ?? '';
}

/** `pnpm <name>` opening a line, the whole name: `lint:md` is not `lint`. */
const LISTED_SCRIPT = /^[ \t]*pnpm (?:run )?(\S+)/m;

/** The first word of an unindented line; a continuation line is indented. */
const LISTED_SUBCOMMAND = /^(\S+)/m;

/** The same, with the description a documented subcommand has. */
const DESCRIBED_SUBCOMMAND = /^([a-z][a-z-]*)(?=\s{2,}\S)/m;

function listedScripts(): string[] {
  return extractAll(commandList('sh'), LISTED_SCRIPT);
}

function listedSubcommands(): string[] {
  return extractAll(commandList('text'), LISTED_SUBCOMMAND);
}

function cliCommands(): string[] {
  return extractAll(codeOf('packages/cli/src/index.ts'), CLI_COMMAND);
}

function packageScripts(): string[] {
  const manifest = JSON.parse(readRepoFile('package.json')) as { scripts?: Record<string, string> };
  return Object.keys(manifest.scripts ?? {})
    .filter((name) => !NOT_FOR_HUMANS.has(name))
    .sort();
}

describe('G14 — documented commands', () => {
  it('extracts a plausible number from each side', () => {
    // Any of these patterns could stop matching after a reformat and turn
    // every check below into a comparison against nothing.
    expectFound(cliCommands(), 'CLI subcommands', 4);
    expectFound(packageScripts(), 'package.json scripts', 6);
    expectFound(listedSubcommands(), `CLI subcommands listed in ${AGENTS_DOC}`, 4);
    expectFound(listedScripts(), `pnpm scripts listed in ${AGENTS_DOC}`, 6);
  });

  it('documents every CLI subcommand', () => {
    // The name at the start of its line, never a bare `\bname\b` search: that
    // passed an undocumented `covers`, because `status`'s description reads
    // "covers still missing". A gate that matches prose matches anything.
    const listed = new Set(extractAll(commandList('text'), DESCRIBED_SUBCOMMAND));
    const missing = cliCommands().filter((name) => !listed.has(name));

    expect(
      missing,
      `registered by the CLI but absent from AGENTS.md's Commands block: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('documents every pnpm script', () => {
    const listed = new Set(listedScripts());
    const missing = packageScripts().filter((name) => !listed.has(name));

    expect(
      missing,
      `in package.json but absent from AGENTS.md's Commands block: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('documents no pnpm script that no longer exists', () => {
    // `install` is pnpm's own command and the one entry with no script behind it.
    const real = new Set([...packageScripts(), 'install']);
    // The prose too: a line there that opens with a dead command misleads as well.
    const opening = extractAll(documentedCommandsSection(), /^\s*pnpm ([a-z][a-z0-9:-]*)/m);
    const ghosts = [...new Set([...listedScripts(), ...opening])].filter((name) => !real.has(name));

    expect(
      ghosts,
      `listed in AGENTS.md but not in package.json's scripts: ${ghosts.join(', ')}`,
    ).toEqual([]);
  });

  it('documents no CLI subcommand that no longer exists', () => {
    const real = new Set(cliCommands());
    const ghosts = listedSubcommands().filter((name) => !real.has(name));

    expect(
      ghosts,
      `listed in AGENTS.md but not registered by the CLI: ${ghosts.join(', ')}`,
    ).toEqual([]);
  });

  it('reads a subcommand in either quote form', () => {
    expect(extractAll('.command(\'add\')\n.command("build")', CLI_COMMAND)).toEqual([
      'add',
      'build',
    ]);
  });

  it('reads whole names, and only the one that opens a line', () => {
    expect(
      extractAll('pnpm lint:md   # after pnpm lint\n  pnpm odd_name\n', LISTED_SCRIPT),
    ).toEqual(['lint:md', 'odd_name']);
    expect(
      extractAll('status    covers  missing\n          swap  them\n', LISTED_SUBCOMMAND),
    ).toEqual(['status']);
  });

  it('keeps the three gate commands documented, by name', () => {
    // CONTRIBUTING.md calls these three "the contract". Named individually so
    // that dropping one from the docs cannot be masked by the set comparisons
    // above, which only ever check what still exists against what is written.
    const listed = listedScripts();
    for (const name of ['test', 'build', 'gate:public']) {
      expect(listed, `pnpm ${name} is the contract and must stay documented`).toContain(name);
    }
  });
});
