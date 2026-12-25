/**
 * What `findingsOf` refuses, held on files planted for the purpose.
 *
 * Every case here is a way for a function to leave a count without a trace, and
 * Oxlint reports each of them as silence. The counters' own specs hold what a
 * count says; this holds that nothing can be missing from one.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findingsOf, optionsOf, type CountingRule } from './oxlint-report.ts';

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'stacks-oxlint-'));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function plant(name: string, text: string): string {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
}

const COMPLEXITY: CountingRule = {
  config: 'oxlint.complexity.json',
  name: 'complexity',
  code: 'eslint(complexity)',
};

/** The counter's rule under a config of the test's own. */
function under(name: string, config: Record<string, unknown>): CountingRule {
  const rules = { complexity: ['warn', { max: 0 }] };
  const text = JSON.stringify({
    plugins: [],
    categories: { correctness: 'off' },
    rules,
    ...config,
  });
  return { ...COMPLEXITY, config: plant(name, text) };
}

describe('findingsOf', () => {
  it('refuses a file the config ignores, and names it', async () => {
    const ignoring = under('ignoring.json', { ignorePatterns: ['**/skipped.ts'] });
    const files = [
      plant('kept.ts', 'export function kept() {}\n'),
      plant('skipped.ts', 'export function skipped() {}\n'),
    ];
    await expect(findingsOf(ignoring, files)).rejects.toThrow(/linted 1 of 2 .*skipped\.ts/s);
  });

  it('refuses a file that does not parse, beside one that does', async () => {
    const files = [
      plant('parses.ts', 'export function fine() {}\n'),
      plant('broken.ts', 'export function broken( {\n'),
    ];
    await expect(findingsOf(COMPLEXITY, files)).rejects.toThrow(/could not count .*broken\.ts/);
  });

  it.each([
    ['eslint, next line', '// eslint-disable-next-line complexity\nfunction hidden() {}\n', 2],
    ['oxlint, next line', '// oxlint-disable-next-line complexity\nfunction hidden() {}\n', 2],
    ['the same line', 'function hidden() {} // oxlint-disable-line\n', 1],
    [
      'a whole file, no rule named',
      'const a = 1;\n/* eslint-disable */\nfunction hidden() {}\n',
      3,
    ],
  ])('refuses a disable directive that hides a function: %s', async (_name, text, line) => {
    const file = plant('hidden.ts', text);
    await expect(findingsOf(COMPLEXITY, [file])).rejects.toThrow(
      new RegExp(`disable directive suppresses complexity on .*hidden\\.ts:${String(line)}\\b`),
    );
  });

  it('allows a directive that hides nothing, and the words in a string', async () => {
    const file = plant(
      'unused.ts',
      "// oxlint-disable-next-line no-console\nexport const text = 'eslint-disable';\n" +
        'export function counted() {}\n',
    );
    const found = await findingsOf(COMPLEXITY, [file]);
    expect(found.map((finding) => finding.line)).toEqual([3]);
  });

  it('places a finding in characters, where Oxlint counts bytes', async () => {
    const file = plant('wide.ts', "const s = 'é😀'; function after() {}\n");
    const [found] = await findingsOf(COMPLEXITY, [file]);
    expect(found).toMatchObject({ line: 1, column: 18, text: 'function after() {}' });
    expect(found?.endColumn).toBe(37);
  });

  it('reads a file named twice once', async () => {
    const file = plant('once.ts', 'export function once() {}\n');
    await expect(findingsOf(COMPLEXITY, [file, file])).resolves.toHaveLength(1);
  });
});

describe('optionsOf', () => {
  it('refuses a config with no such rule', async () => {
    await expect(optionsOf(under('none.json', { rules: {} }))).rejects.toThrow(/no `complexity`/);
  });

  it('refuses overrides, which no one stamp can describe', async () => {
    const split = under('split.json', {
      overrides: [{ files: ['**/*.ts'], rules: { complexity: ['warn', { max: 5 }] } }],
    });
    await expect(optionsOf(split)).rejects.toThrow(/overrides/);
  });
});
