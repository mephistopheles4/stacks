import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { dirname, relative } from 'node:path';

/**
 * A Stryker reporter that writes each result down as it arrives.
 *
 * Stryker writes its own report once, after the last mutant, so a night that was
 * cut off kept nothing. `scripts/lib/mutation-journal.ts` turns that journal into
 * a report Stryker can carry on from (ADR-0306).
 *
 * ⚠️ **It is loaded from the command line in `metrics.yml`, never from
 * `stryker.config.mjs`.** `plugins` is part of `configHash`, so naming it there
 * would say the scores before and after can't be compared, and they can.
 *
 * `.mjs` because Stryker loads a plugin with a plain `import()`.
 */
const FILE = 'artifacts/stryker/current/journal.jsonl';

const inRepo = (file) => (file ? relative(process.cwd(), file).replaceAll('\\', '/') : '');

export class JournalReporter {
  #fd;
  #short = new Map();

  onDryRunCompleted({ result }) {
    const file = process.env.STRYKER_JOURNAL ?? FILE;
    mkdirSync(dirname(file), { recursive: true });
    this.#fd = openSync(file, 'w');
    // A test's own id holds its whole name, and a mutant lists every test that
    // covers it: numbers keep a full night near 18 MB, and names made it 146.
    this.#short = new Map(result.tests.map(({ id }, index) => [id, String(index)]));
    this.#write({
      tests: result.tests.map(({ id, name, fileName }) => ({
        id: this.#short.get(id),
        name,
        file: inRepo(fileName),
      })),
    });
  }

  onMutantTested({ fileName, ...mutant }) {
    const short = (ids) => ids?.map((id) => this.#short.get(id) ?? id);
    this.#write({
      file: inRepo(fileName),
      mutant: { ...mutant, coveredBy: short(mutant.coveredBy), killedBy: short(mutant.killedBy) },
    });
  }

  wrapUp() {
    if (this.#fd !== undefined) closeSync(this.#fd);
    this.#fd = undefined;
  }

  // One write for a whole line, so a run that is killed can break the last line only.
  #write(entry) {
    if (this.#fd !== undefined) writeSync(this.#fd, `${JSON.stringify(entry)}\n`);
  }
}

export const strykerPlugins = [
  { kind: 'Reporter', name: 'journal', injectableClass: JournalReporter },
];
