/**
 * A one-off tool: turns each old, unquoted `## About` section into the block
 * quote `insertBodySection` writes today (STACKS-14).
 *
 * ⚠️ **It never merges.** The owner runs it once, from one reviewed commit.
 *
 * `plan` lists what would change and writes nothing in the vault, `write` backs
 * up and changes only what the plan lists, and `restore` puts the old bytes
 * back, a half-written note included. Any doubt about a note refuses that note
 * and no other. No line this tool prints holds note text; the adapter's own
 * warnings about a note it skips are printed by the adapter.
 *
 * ⚠️ **The run folder holds private note text outside the vault**: whole notes
 * and `## About` sections. That is an exception to invariant 2 and ADR-0100, by
 * the approved plan, and the owner deletes the folder after a week at most.
 */
import { createHash } from 'node:crypto';
import { mkdir, open, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parse as parseYaml } from 'yaml';
import { FRONTMATTER_BLOCK } from '../frontmatter.ts';
import { MAX_DESCRIPTION_CODE_POINTS, ObsidianAdapter } from './obsidian-adapter.ts';
import {
  atxHeading,
  disarmBodyText,
  extractThoughts,
  headingOf,
  isDefaultBuild,
  MAX_BODY_CODE_POINTS,
  oddLineEnding,
  overBodyCap,
  parseBody,
  quoteBodyText,
  rootBlocks,
  type Block,
} from './thoughts-section.ts';

/** What the tool makes of one note. */
export type NotePlan =
  /** No `## About`. */
  | { readonly kind: 'none' }
  | { readonly kind: 'empty' | 'quoted'; readonly endsAt: EndsAt }
  /** `reason` names the shape, never the text. */
  | { readonly kind: 'refused'; readonly reason: string }
  | {
      readonly kind: 'quote';
      readonly after: Buffer;
      readonly oldText: string;
      readonly newText: string;
      readonly endsAt: EndsAt;
    };

/** What the section runs up to, which is where the owner's own words could sit. */
type EndsAt = 'Notes' | 'Thoughts' | 'end';

/** A refusal's reason, thrown from inside the planner and caught at its edge. */
class Refusal extends Error {}

const ABOUT = 'About';
const HEADINGS = new Set(['atxHeading', 'setextHeading']);
/** Root-level tokens that are blank space between blocks. */
const BLANK = new Set([
  'lineEnding',
  'lineEndingBlank',
  'blankLineEnding',
  'linePrefix',
  'whitespace',
]);

/** What the tool would do with a note's bytes, or why it leaves them alone. */
export function planNote(bytes: Buffer, parserEntry = import.meta.resolve('micromark')): NotePlan {
  try {
    return planOrRefuse(bytes, parserEntry);
  } catch (error) {
    // R9's second half. The error itself is dropped: it may quote the note.
    const reason = error instanceof Refusal ? error.message : 'the parser failed on the note';
    return { kind: 'refused', reason };
  }
}

function planOrRefuse(bytes: Buffer, parserEntry: string): NotePlan {
  // Not how a section is found: a note without the word has no such heading,
  // so none of the refusals below is worth the owner's time on it.
  if (!bytes.includes(ABOUT)) return { kind: 'none' };

  const source = decode(bytes);
  if (oddLineEnding(source)) throw new Refusal('it holds a line ending other than LF or CRLF');
  if (overBodyCap(source)) {
    throw new Refusal(`its body is over ${String(MAX_BODY_CODE_POINTS)} characters`);
  }
  if (!isDefaultBuild(parserEntry)) {
    throw new Refusal('the parser loaded its development build (check NODE_OPTIONS)');
  }

  const frontmatter = FRONTMATTER_BLOCK.exec(source);
  if (frontmatter === null) throw new Refusal('it has no properties block');
  const bodyStart = frontmatter.index + frontmatter[0].length;
  const body = source.slice(bodyStart);
  const section = findAbout(body);
  if (section === undefined) return { kind: 'none' };

  const { blocks, start, end, endsAt } = section;
  // Before the two shapes that need no quoting: a description that opens with a
  // heading of its own ends its section there, and looks empty.
  if (endsAt === 'other') {
    throw new Refusal('the section ends at a heading other than `## Notes` or `## Thoughts`');
  }
  if (blocks.length === 0) return { kind: 'empty', endsAt };
  if (blocks.every((block) => block.token.type === 'blockQuote')) return { kind: 'quoted', endsAt };

  const raw = body.slice(start, end);
  // R6 before R4: a fence that swallows `## Notes` leaves a line the text
  // reads as a heading and the parse does not.
  if (
    raw.split(/\r?\n/).filter((line) => atxHeading(line) !== undefined).length > headings(blocks)
  ) {
    throw new Refusal('it is unclear where the section ends, perhaps because of a code fence');
  }
  if (headings(blocks) > 0) throw new Refusal('the section holds a heading');
  if (blocks.some((block) => holds(block, new Set(['blockQuote'])))) {
    throw new Refusal('the section is part quoted, part plain');
  }

  const crlf = source.includes('\r\n');
  if (crlf && /(?<!\r)\n/.test(source)) throw new Refusal('it mixes LF and CRLF line endings');
  const eol = crlf ? '\r\n' : '\n';

  // The text as the writer would be handed it. The blank lines around it stay;
  // an indent on its first line goes, since four spaces before the `>` would
  // read as code.
  const text = raw.trim();
  const newText = quoteBodyText(disarmBodyText(text)).split('\n').join(eol);
  if ([...newText].length > MAX_DESCRIPTION_CODE_POINTS) {
    throw new Refusal(
      `the section would be over ${String(MAX_DESCRIPTION_CODE_POINTS)} characters once quoted`,
    );
  }
  const lead = /^\s*/.exec(raw)?.[0] ?? '';
  const above = lead.slice(0, lead.lastIndexOf('\n') + 1);
  const below = raw.slice(raw.trimEnd().length);
  const quoted = above + newText + below;
  const afterBody = body.slice(0, start) + quoted + body.slice(end);
  const after = source.slice(0, bodyStart) + afterBody;
  if (overBodyCap(after)) {
    throw new Refusal(`its body would be over ${String(MAX_BODY_CODE_POINTS)} characters`);
  }

  // R8: a tidy-up must never put new words on the site, or take any off it.
  if (JSON.stringify(extractThoughts(source)) !== JSON.stringify(extractThoughts(after))) {
    throw new Refusal(
      'quoting it would change what the note publishes, or why its Thoughts are withheld',
    );
  }

  const reread = findAbout(afterBody);
  if (
    reread?.blocks.length !== 1 ||
    reread.blocks[0]?.token.type !== 'blockQuote' ||
    outline(afterBody) !== outline(body)
  ) {
    throw new Refusal('the quoted text does not read back as one quote under one `## About`');
  }

  return { kind: 'quote', after: Buffer.from(after, 'utf8'), oldText: text, newText, endsAt };
}

/** The bytes as text, refused unless they come back the same. */
function decode(bytes: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Refusal('it is not valid UTF-8');
  }
}

interface AboutSection {
  /** The blocks between the headings, blank space left out. */
  readonly blocks: readonly Block[];
  /** Offsets in the body: the end of the heading, and the start of what follows the section. */
  readonly start: number;
  readonly end: number;
  readonly endsAt: EndsAt | 'other';
}

/** The note's one `## About`, found by the parse; the text is only asked to agree. */
function findAbout(body: string): AboutSection | undefined {
  const events = parseBody(body);
  const blocks = rootBlocks(events);
  const abouts = blocks.filter((block) => headingOf(block)?.text === ABOUT);
  // Every `About` heading at any depth: one inside a list or a quote is not at the root.
  const everywhere = events.filter(
    ([kind, token, context]) =>
      kind === 'enter' &&
      (token.type === 'atxHeadingText' || token.type === 'setextHeadingText') &&
      context.sliceSerialize(token).trim() === ABOUT,
  ).length;
  const inText = body.split(/\r?\n/).filter((line) => atxHeading(line)?.text === ABOUT).length;

  if (everywhere === 0 && inText === 0) return undefined;
  const [about] = abouts;
  const heading = about === undefined ? undefined : headingOf(about);
  if (everywhere > 1 || (everywhere === 1 && (heading?.level !== 2 || heading.setext))) {
    throw new Refusal(
      'it has more than one `About` heading, or one that is not a plain `## About`',
    );
  }
  if (about === undefined || inText !== 1) {
    throw new Refusal('it is unclear where `## About` is, perhaps because of a code fence');
  }

  const at = blocks.indexOf(about);
  const next = blocks.findIndex(
    (block, index) => index > at && (headingOf(block)?.level ?? 9) <= 2,
  );
  const closing = blocks[next];
  for (const block of [about, closing]) {
    if (block === undefined) continue;
    const { start, end } = block.token;
    if (body.slice(start.offset, end.offset) !== block.context.sliceSerialize(block.token)) {
      throw new Refusal('it is unclear where the section starts or ends');
    }
  }

  const end = closing === undefined ? undefined : headingOf(closing);
  const plain = end?.level === 2 && !end.setext;
  return {
    blocks: blocks
      .slice(at + 1, closing === undefined ? undefined : next)
      .filter((block) => !BLANK.has(block.token.type)),
    start: about.token.end.offset,
    end: closing === undefined ? body.length : lineStart(body, closing.token.start.offset),
    endsAt:
      end === undefined
        ? 'end'
        : plain && (end.text === 'Notes' || end.text === 'Thoughts')
          ? end.text
          : 'other',
  };
}

/** A heading may be indented, and its indent is no part of the section above it. */
function lineStart(body: string, offset: number): number {
  return offset === 0 ? 0 : body.lastIndexOf('\n', offset - 1) + 1;
}

function holds(block: Block, types: ReadonlySet<string>): boolean {
  return (
    types.has(block.token.type) ||
    block.inner.some(([kind, token]) => kind === 'enter' && types.has(token.type))
  );
}

function headings(blocks: readonly Block[]): number {
  return blocks.reduce(
    (count, block) =>
      count +
      (HEADINGS.has(block.token.type) ? 1 : 0) +
      block.inner.filter(([kind, token]) => kind === 'enter' && HEADINGS.has(token.type)).length,
    0,
  );
}

/** Every heading at any depth, in order, as one comparable string. */
function outline(body: string): string {
  return JSON.stringify(
    parseBody(body)
      .filter(([kind, token]) => kind === 'enter' && HEADINGS.has(token.type))
      .map(([, token, context]) => [token.type, context.sliceSerialize(token)]),
  );
}

/** What the commands reach outside themselves for, so a test can stand in. */
export interface Io {
  readonly print: (line: string) => void;
  readonly ask: (question: string) => Promise<string>;
  /** Puts these bytes into this note: `saveInPlace`, or a test's way of being cut off. */
  readonly save: (path: string, bytes: Buffer) => Promise<void>;
  /** Puts these bytes into a new backup copy. */
  readonly copy: (path: string, bytes: Buffer) => Promise<void>;
}

export interface Folders {
  readonly vault: string;
  readonly run: string;
}

/** A stop with a message for the owner: printed as it stands, with no stack. */
export class Stop extends Error {}

interface Entry {
  /** Vault-relative, forward slashes, as a `BookRecord` carries it. */
  readonly path: string;
  /** SHA-256 of the file now, and of the file as it would be. */
  readonly before: string;
  readonly after: string;
}

const PLAN = 'plan.json';
const PREVIEW = 'preview.txt';
const BACKUP = 'backup';
/** In the run folder: what a cut-off note held just before `restore` repaired it. */
const CUT_OFF = 'cut-off';
/**
 * Ends the name of the marker that stands beside a note for as long as its
 * bytes are being replaced. It holds the run folder, so a later run can say
 * where the backup is.
 */
const MARKER = '.quote-about-unfinished';

/** Lists what would change. Writes the run folder and nothing in the vault. */
export async function plan(folders: Folders, io: Io): Promise<void> {
  const { vault, run } = await checkFolders(folders);
  if (await isInUse(run)) throw new Stop(`${run} is already in use. Name a new folder.`);
  await stopIfCutOff(vault);

  const entries: Entry[] = [];
  const preview: string[] = [];
  const listed: string[] = [];
  const refused: string[] = [];
  const quoted: string[] = [];
  const empty: string[] = [];
  for (const { path, title } of await books(vault)) {
    let bytes: Buffer;
    try {
      bytes = await readFile(inFolder(vault, path));
    } catch {
      refused.push(`  ${title}   it could not be read   (${shown(path)})`);
      continue;
    }
    const result = planNote(bytes);
    if (result.kind === 'quoted' || result.kind === 'empty') {
      const list = result.kind === 'quoted' ? quoted : empty;
      list.push(
        result.endsAt === 'Thoughts' ? `  ${title}${CHECK.Thoughts}   (${shown(path)})` : '',
      );
    } else if (result.kind === 'refused') {
      refused.push(`  ${title}   ${result.reason}   (${shown(path)})`);
    } else if (result.kind === 'quote') {
      entries.push({ path, before: sha256(bytes), after: sha256(result.after) });
      const lines = result.oldText.split('\n').length;
      listed.push(
        `  ${title}   ${String(lines)} ${lines === 1 ? 'line' : 'lines'}${CHECK[result.endsAt]}   (${shown(path)})`,
      );
      preview.push(
        `======== ${path}`,
        '-------- now',
        result.oldText,
        '-------- quoted',
        result.newText,
        '',
      );
    }
  }

  await mkdir(run, { recursive: true });
  await writeFile(join(run, PREVIEW), preview.join('\n'));
  // Last, so a folder holding a plan holds all of it.
  await writeFile(join(run, PLAN), `${JSON.stringify({ vault, notes: entries }, null, 2)}\n`);

  for (const [heading, notes] of [
    ['would quote   ', listed],
    ['already quoted', quoted],
    ['empty         ', empty],
    ['refused       ', refused],
  ] as const) {
    io.print(`${heading}  ${String(notes.length)}`);
    for (const line of notes) if (line !== '') io.print(line);
  }
  if (refused.length > 0) {
    io.print(
      'A refused note stays as it is. Fix or quote it by hand, then run plan again with a new folder.',
    );
  }
  io.print(
    entries.length === 0
      ? 'No note was changed, and there is nothing to quote.'
      : `No note was changed. Read ${join(run, PREVIEW)} in an editor, not in the terminal. Delete any entry you do not want from ${PLAN} beside it, from { to } with the comma after it. Then run write.`,
  );
}

const CHECK = {
  Notes: '',
  Thoughts: '   Thoughts come right after: open the note and check they are your own words',
  end: `   runs to the end of the note: check in ${PREVIEW} that none of it is your own writing`,
} as const;

const NO_DEPLOY =
  'Do not build or deploy the site until a new plan runs through and names no unfinished note.';

/** Backs up, then quotes, the notes the plan still lists. */
export async function write(folders: Folders, io: Io): Promise<void> {
  const { vault, run } = await checkFolders(folders);
  await stopIfCutOff(vault);
  const sorted = await sortEntries(vault, run);

  const ready: { entry: Entry; title: string; old: Buffer; after: Buffer }[] = [];
  let done = 0;
  for (const { entry, title, bytes } of sorted) {
    if (bytes === undefined)
      io.print(`skipped, it cannot be read or is no longer among the books: ${title}`);
    else if (sha256(bytes) === entry.after) done++;
    else if (sha256(bytes) !== entry.before) io.print(`skipped, changed since the plan: ${title}`);
    else {
      const result = planNote(bytes);
      if (result.kind === 'quote' && sha256(result.after) === entry.after) {
        ready.push({ entry, title, old: bytes, after: result.after });
      } else io.print(`skipped, it no longer comes out as planned: ${title}`);
    }
  }
  if (done > 0) io.print(`already done: ${String(done)}`);
  if (ready.length === 0) {
    io.print('Nothing to write.');
    return;
  }

  const backup = join(run, BACKUP);
  io.print(`${String(ready.length)} to quote. Their old copies go to ${backup}`);
  io.print(NO_DEPLOY);
  if ((await io.ask('Type write to go on: ')).trim() !== 'write') {
    io.print('Nothing was written.');
    return;
  }

  for (const { entry, title, old } of ready) {
    const copy = inFolder(backup, entry.path);
    try {
      if ((await hashOf(copy)) !== entry.before) {
        await mkdir(dirname(copy), { recursive: true });
        await io.copy(copy, old);
      }
      if ((await hashOf(copy)) !== entry.before) throw new Error('the copy differs');
    } catch {
      throw new Stop(`The backup copy of ${title} failed. No note was changed in this run.`);
    }
  }

  let written = 0;
  try {
    for (const { entry, title, after } of ready) {
      if (await putNote(vault, entry, title, { from: entry.before, to: after, run }, io)) written++;
    }
  } finally {
    io.print(`Quoted ${String(written)} of ${String(ready.length)}.`);
  }
  io.print('Run plan again with a new folder to check.');
  io.print(
    `${run} holds full copies of private notes. Keep it off any sync, and delete it and any later plan folder after a week at most.`,
  );
}

/**
 * Puts the old bytes back on every note nobody has edited since, and on one a
 * cut-off run left half-written.
 */
export async function restore(folders: Folders, io: Io): Promise<void> {
  const { vault, run } = await checkFolders(folders);
  const cutOff = new Set(
    (await cutOffNotes(vault)).filter((note) => note.run === run).map(({ path }) => path),
  );
  let restored = 0;
  let untouched = 0;
  for (const { entry, title, bytes } of await sortEntries(vault, run, cutOff)) {
    const half = cutOff.has(entry.path);
    const now = bytes === undefined ? undefined : sha256(bytes);
    if (bytes === undefined || now === undefined) {
      io.print(`left, it cannot be read or is no longer among the books: ${title}`);
    } else if (now === entry.before) {
      untouched++;
      if (half) await rm(marker(vault, entry.path));
    } else if (now !== entry.after && !half) io.print(`left, edited since: ${title}`);
    else {
      const copy = await readOr(inFolder(join(run, BACKUP), entry.path));
      if (copy === undefined || sha256(copy) !== entry.before) {
        io.print(`left, its backup copy is missing or damaged: ${title}`);
        continue;
      }
      if (now !== entry.after) {
        // Half-written, or edited after it was: nothing can tell, so it is kept.
        const kept = `${inFolder(join(run, CUT_OFF), entry.path)}.${now}`;
        await mkdir(dirname(kept), { recursive: true });
        await writeFile(kept, bytes, { flush: true });
        io.print(`repairing, it was cut off while saving: ${title}`);
        io.print(
          `  what it held is kept in ${join(run, CUT_OFF)}. An edit made since the cut, \`private: true\` included, is only in that copy: put it back by hand.`,
        );
      }
      if (await putNote(vault, entry, title, { from: now, to: copy, run }, io)) restored++;
    }
  }
  io.print(`Restored ${String(restored)}. Already as they were: ${String(untouched)}.`);
  await stopIfCutOff(vault);
}

/**
 * Replaces one note's bytes in place and reads them back. In place, because a
 * rename would give the note a new creation date, which nothing can put back.
 * A cut can therefore leave half a note: the marker says so until the bytes
 * have been read back, and every caller holds a checked backup first.
 *
 * Asks for the note's hash again before it starts: the note may have been
 * edited while `write` waited for the word.
 */
async function putNote(
  vault: string,
  entry: Entry,
  title: string,
  { from, to, run }: { readonly from: string; readonly to: Buffer; readonly run: string },
  io: Io,
): Promise<boolean> {
  const path = inFolder(vault, entry.path);
  if ((await hashOf(path)) !== from) {
    io.print(`skipped, changed just now: ${title}`);
    return false;
  }
  const mark = marker(vault, entry.path);
  try {
    // One already there is left alone: emptied by a cut, it would lose the way to the backup.
    if ((await readOr(mark))?.toString('utf8') !== run) await writeFile(mark, run, { flush: true });
  } catch {
    await rm(mark, { force: true }).catch(() => undefined);
    throw new Stop(
      `Stopped: ${title} is as it was. No marker file could be put beside it, perhaps because its file name is too long. Take it off ${PLAN}, then run the same command again.`,
    );
  }
  const failed = await io.save(path, to).then(
    () => false,
    () => true,
  );
  const now = await hashOf(path);
  if (now === sha256(to)) {
    await rm(mark);
    return true;
  }
  if (failed && now === from) {
    const free = 'Close whatever has it open, or clear its read-only setting';
    if (from !== entry.before && from !== entry.after) {
      throw new Stop(
        `Stopped: ${title} could not be saved, and is still half-written. ${free}, then run restore again. ${NO_DEPLOY}`,
      );
    }
    await rm(mark);
    throw new Stop(
      `Stopped: ${title} could not be saved, and is as it was. ${free}, or take it off ${PLAN}. Then run the same command again.`,
    );
  }
  throw new Stop(`Stopped: ${title} does not read back as it was written. ${repair(run)}`);
}

/** Writes over a file's own bytes, so the file keeps its creation date. */
export async function saveInPlace(path: string, bytes: Buffer): Promise<void> {
  const file = await open(path, 'r+');
  try {
    await file.writeFile(bytes);
    await file.truncate(bytes.length);
    await file.sync();
  } finally {
    await file.close();
  }
}

/** Writes a copy through to the disk, so a power cut cannot lose it once a note is touched. */
export async function writeCopy(path: string, bytes: Buffer): Promise<void> {
  await writeFile(path, bytes, { flush: true });
}

function marker(vault: string, path: string): string {
  return `${inFolder(vault, path)}${MARKER}`;
}

/** Every note a run was cut off in, and the run folder that holds its backup. */
async function cutOffNotes(vault: string): Promise<{ path: string; run: string }[]> {
  const names = await readdir(vault, { recursive: true });
  return Promise.all(
    names
      .filter((name) => name.endsWith(MARKER))
      .map(async (name) => ({
        path: name.slice(0, -MARKER.length).split(sep).join('/'),
        run: await readFile(join(vault, name), 'utf8'),
      })),
  );
}

async function stopIfCutOff(vault: string): Promise<void> {
  const [note] = await cutOffNotes(vault);
  if (note === undefined) return;
  if (note.run === '') {
    // Filled and flushed before the note is opened, so the note was not reached.
    throw new Stop(
      `A run was cut off just before saving ${shown(note.path)}, and did not touch it. Delete the empty file beside it that ends in ${MARKER}, then run the same command again.`,
    );
  }
  throw new Stop(`A run was cut off while saving ${shown(note.path)}. ${repair(note.run)}`);
}

function repair(run: string): string {
  return [
    `Run restore with --run "${shown(run)}" first: it puts back the old text of every note that run quoted, this one included.`,
    'Then run write again to finish.',
    NO_DEPLOY,
    `If that does not help, copy the note back from the ${BACKUP} folder there by hand,`,
    `then delete the file beside it that ends in ${MARKER}.`,
  ].join(' ');
}

/**
 * The plan's entries, each with its title and its bytes now, or none when it is
 * not a book any more. A cut-off note may have lost what made it one, so those
 * are read whatever they are.
 */
async function sortEntries(
  vault: string,
  run: string,
  cutOff: ReadonlySet<string> = new Set(),
): Promise<{ entry: Entry; title: string; bytes: Buffer | undefined }[]> {
  const saved = await readPlan(run);
  if (saved.vault !== vault) throw new Stop(`The plan in ${run} was made for another vault.`);
  const titles = new Map((await books(vault)).map(({ path, title }) => [path, title]));
  return Promise.all(
    saved.notes.map(async (entry) => {
      const title = titles.get(entry.path);
      const read = title !== undefined || cutOff.has(entry.path);
      return {
        entry,
        title: title ?? shown(entry.path),
        bytes: read ? await readOr(inFolder(vault, entry.path)) : undefined,
      };
    }),
  );
}

async function readPlan(run: string): Promise<{ vault: string; notes: Entry[] }> {
  const source = await readOr(join(run, PLAN));
  if (source === undefined) throw new Stop(`There is no ${PLAN} in ${run}. Run plan first.`);
  let data: unknown;
  try {
    // Deleting an entry can leave its comma behind, alone on a line or after a
    // bracket or another comma. No line of text ends that way: its quote comes
    // between. YAML reads all JSON, and allows one comma after the last entry.
    const text = source.toString('utf8').replace(/(^|[[,])[ \t]*,[ \t\r]*$/gm, '$1');
    data = parseYaml(text);
  } catch {
    data = undefined;
  }
  if (!isPlan(data)) {
    throw new Stop(
      `${PLAN} cannot be read. Delete whole entries only, from { to } with the comma after it.`,
    );
  }
  return data;
}

function isPlan(data: unknown): data is { vault: string; notes: Entry[] } {
  if (typeof data !== 'object' || data === null) return false;
  const { vault, notes } = data as Record<string, unknown>;
  return typeof vault === 'string' && Array.isArray(notes) && notes.every(isEntry);
}

function isEntry(data: unknown): data is Entry {
  if (typeof data !== 'object' || data === null) return false;
  const { path, before, after } = data as Record<string, unknown>;
  return [path, before, after].every((value) => typeof value === 'string');
}

/** Both folders with every link resolved, or a stop. */
async function checkFolders({ vault, run }: Folders): Promise<Folders> {
  const realVault = await realpath(vault).catch(() => undefined);
  if (realVault === undefined || !(await stat(realVault)).isDirectory()) {
    throw new Stop('--vault is not a folder.');
  }
  const realRun = await resolveLinks(resolve(run));
  if (isInside(realVault, realRun)) {
    throw new Stop('The run folder is inside the vault. Pick one outside it.');
  }
  for (let folder = realRun; ; folder = dirname(folder)) {
    // A folder in a checkout, a file in a linked worktree.
    if (await exists(join(folder, '.git'))) {
      throw new Stop('The run folder is inside a Git checkout. Pick one outside it.');
    }
    if (folder === dirname(folder)) break;
  }
  return { vault: realVault, run: realRun };
}

/** The real path of a folder that may not exist yet: its nearest real parent, then the rest. */
async function resolveLinks(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    const parent = dirname(path);
    // A link to nowhere exists and has no real path, so where it leads is unknown.
    if (codeOf(error) !== 'ENOENT' || parent === path || (await isListed(path))) {
      throw new Stop('The run folder cannot be resolved. Pick another.');
    }
    return join(await resolveLinks(parent), relative(parent, path));
  }
}

async function isListed(path: string): Promise<boolean> {
  return (await readdir(dirname(path)).catch((): string[] => [])).includes(
    relative(dirname(path), path),
  );
}

function isInside(folder: string, path: string): boolean {
  const between = relative(folder, path);
  return between !== '..' && !between.startsWith(`..${sep}`) && !isAbsolute(between);
}

async function isInUse(run: string): Promise<boolean> {
  if (!(await exists(run))) return false;
  return (await readdir(run).catch(() => ['a file'])).length > 0;
}

async function books(vault: string): Promise<{ path: string; title: string }[]> {
  const records = await new ObsidianAdapter(vault).listBooks();
  return records.map(({ sourcePath, title }) => ({ path: sourcePath, title: shown(title) }));
}

/**
 * A title or path as one plain terminal line. A title can be a provider's, and
 * an escape sequence in one could hide a line of the list the owner approves.
 */
function shown(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ');
}

function inFolder(folder: string, path: string): string {
  return join(folder, ...path.split('/'));
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function hashOf(path: string): Promise<string | undefined> {
  const bytes = await readOr(path);
  return bytes === undefined ? undefined : sha256(bytes);
}

/** The file's bytes, or nothing when it cannot be read. */
async function readOr(path: string): Promise<Buffer | undefined> {
  return readFile(path).catch(() => undefined);
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

function codeOf(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : 'no code';
}

const USAGE = [
  'Run it from the repository root, naming both folders:',
  '  pnpm exec tsx packages/core/src/adapters/quote-about.ts <command> --vault <folder> --run <folder>',
  '  plan     list what would change, into a new run folder',
  '  write    back up and quote the notes that plan lists',
  '  restore  put the old text back',
].join('\n');
const COMMANDS = { plan, write, restore } as const;

/** Runs one command and answers its exit code. Both folders must be named: neither has a default. */
export async function main(args: readonly string[], io: Io): Promise<number> {
  let command: string | undefined;
  let vault: string | undefined;
  let run: string | undefined;
  try {
    const parsed = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: { vault: { type: 'string' }, run: { type: 'string' } },
    });
    command = parsed.positionals.length === 1 ? parsed.positionals[0] : undefined;
    ({ vault, run } = parsed.values);
  } catch {
    command = undefined;
  }
  if ((command !== 'plan' && command !== 'write' && command !== 'restore') || !vault || !run) {
    io.print(USAGE);
    return 1;
  }
  try {
    await COMMANDS[command]({ vault, run }, io);
    return 0;
  } catch (error) {
    // Only a `Stop` is written for the terminal; anything else may name more than it should.
    io.print(
      error instanceof Stop ? error.message : `Stopped on an unexpected error (${codeOf(error)}).`,
    );
    return 1;
  }
}

/** One line from the terminal, or nothing when it closes. */
async function askTerminal(question: string): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await new Promise((answer) => {
      lines.once('close', () => {
        answer('');
      });
      lines.question(question, answer);
    });
  } finally {
    lines.close();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2), {
    print: console.log,
    ask: askTerminal,
    save: saveInPlace,
    copy: writeCopy,
  });
}
