/**
 * Oxlint's report on one counting rule, read so that no function can go missing.
 *
 * Both complexity counters stand on this file. Oxlint has a command line and no
 * library, so the counters run it once per rule and read its JSON
 * ([ADR-0268](../../docs/adr/0268-one-compiler-and-one-linter.md)).
 *
 * ⚠️ **It throws rather than under-count, and JSON makes that harder than a
 * library did.** Oxlint says nothing about a finding a disable comment hides, and
 * nothing about a file it was handed and did not lint: each comes back as silence,
 * which is what a file of no functions looks like. So both are worked out here:
 *
 * - **A file not linted**: the report counts the files it read, and that number
 *   has to be the number asked for.
 * - **A hidden function**: every file holding the text `-disable` is linted twice
 *   in the same run, once as it is and once from a copy whose directives are
 *   broken. A finding only the copy has is one a directive hid (#244). The linter
 *   decides both sides, so nothing here has to know how a directive is written.
 *
 * Anything else in the report that is not the rule's own finding, a parse error
 * first of all, is a throw too.
 */

import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REPO_ROOT } from './repo-root.ts';

/** Oxlint's own entry point, not its `.bin` shim: no shell on Windows. */
const OXLINT = join(REPO_ROOT, 'node_modules/oxlint/bin/oxlint');

/** One counting rule: the config that turns it on alone, and its two spellings. */
export interface CountingRule {
  /** Repo-relative config path. It enables this rule and no other. */
  config: string;
  /** The key under `rules` in that config. */
  name: string;
  /** The `code` Oxlint puts on this rule's findings. */
  code: string;
}

/** One finding of the rule, placed in the file it was made in. */
export interface RuleFinding {
  /** The path as the caller spelled it. */
  file: string;
  message: string;
  /** 1-based, in UTF-16 units, as every other tool here counts. */
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  /** The source the finding covers. */
  text: string;
}

interface Diagnostic {
  message: string;
  code?: string;
  filename: string;
  labels: { span: { offset: number; length: number } }[];
}

interface Report {
  diagnostics: Diagnostic[];
  number_of_files: number;
}

/** One Oxlint process. Its exit code says only that it found something, so the output decides. */
function oxlint(rule: CountingRule, args: readonly string[]): Promise<string> {
  return new Promise((done, fail) => {
    execFile(
      process.execPath,
      [OXLINT, '--config', rule.config, ...args],
      { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (stdout.trim() !== '') done(stdout);
        else
          fail(new Error(`Oxlint said nothing under ${rule.config}: ${stderr}`, { cause: error }));
      },
    );
  });
}

function parsed(rule: CountingRule, output: string): unknown {
  try {
    return JSON.parse(output);
  } catch (error) {
    throw new Error(
      `Oxlint's output under ${rule.config} is not JSON: ${output.trim().slice(0, 400)}`,
      { cause: error },
    );
  }
}

/** Where a byte offset falls. Oxlint counts UTF-8 bytes, columns included. */
function placeOf(source: Buffer, offset: number): { line: number; column: number } {
  const lines = source.subarray(0, offset).toString('utf8').split('\n');
  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 };
}

/** The first file Oxlint was asked for and did not lint. Asked only when the numbers disagree. */
async function firstUnlinted(rule: CountingRule, paths: readonly string[]): Promise<string> {
  const output = await oxlint(rule, ['--debug=files', ...paths]).catch(() => '');
  const linted = new Set(output.split(/\r?\n/).map((path) => resolve(REPO_ROOT, path)));
  return paths.find((path) => !linted.has(resolve(REPO_ROOT, path))) ?? 'one it does not name';
}

/**
 * Every finding of one rule in the given files, or a throw.
 *
 * Paths are repo-relative or absolute, and each file is read once whatever the list repeats.
 */
export async function findingsOf(
  rule: CountingRule,
  files: readonly string[],
): Promise<RuleFinding[]> {
  const asked = [...new Set(files)];
  if (asked.length === 0) return [];

  const copies = mkdtempSync(join(tmpdir(), 'stacks-count-'));
  try {
    /** Every path handed to Oxlint, and the file it stands for. */
    const originals = new Map(asked.map((file) => [resolve(REPO_ROOT, file), file]));
    const undirected = new Map<string, string>();
    const sources = new Map<string, Buffer>();

    for (const [index, file] of asked.entries()) {
      let source: Buffer;
      try {
        source = readFileSync(resolve(REPO_ROOT, file));
      } catch {
        continue; // Not there, so not linted: the file count below refuses it by name.
      }
      sources.set(file, source);
      const text = source.toString('latin1');
      if (!text.includes('-disable')) continue;
      // Same length, and latin1 both ways, so every byte offset still matches the original.
      const copy = join(copies, `${String(index)}.ts`);
      writeFileSync(copy, text.replaceAll('-disable', '-xxxxxxx'), 'latin1');
      undirected.set(resolve(copy), file);
    }

    const paths = [...asked, ...undirected.keys()];
    const output = await oxlint(rule, [
      '--format=json',
      '--no-error-on-unmatched-pattern',
      ...paths,
    ]);
    const report = parsed(rule, output) as Report;

    if (report.number_of_files !== paths.length) {
      throw new Error(
        `Oxlint linted ${String(report.number_of_files)} of ${String(paths.length)} files under ` +
          `${rule.config}; the first it left out is ${await firstUnlinted(rule, paths)}. A file ` +
          'it ignores or cannot find reports no functions, which is indistinguishable from a ' +
          'file that has none, so the population would shrink silently.',
      );
    }

    const found: RuleFinding[] = [];
    const seen = new Set<string>();
    const uncovered: { file: string; offset: number }[] = [];

    for (const { message, code, filename, labels } of report.diagnostics) {
      const path = resolve(REPO_ROOT, filename);
      const file = originals.get(path) ?? undirected.get(path) ?? filename;
      const source = sources.get(file);
      const span = labels[0]?.span;

      if (code !== rule.code || source === undefined || span === undefined) {
        throw new Error(
          `Oxlint could not count ${file} under ${rule.config}: ${message}. A file that does ` +
            'not parse reports no functions, which is indistinguishable from a file that has none.',
        );
      }
      if (undirected.has(path)) {
        uncovered.push({ file, offset: span.offset });
        continue;
      }

      seen.add(`${file}:${String(span.offset)}`);
      const end = placeOf(source, span.offset + span.length);
      found.push({
        file,
        message,
        ...placeOf(source, span.offset),
        endLine: end.line,
        endColumn: end.column,
        text: source.subarray(span.offset, span.offset + span.length).toString('utf8'),
      });
    }

    const hidden = uncovered.find(({ file, offset }) => !seen.has(`${file}:${String(offset)}`));
    if (hidden !== undefined) {
      const { line } = placeOf(sources.get(hidden.file) ?? Buffer.alloc(0), hidden.offset);
      throw new Error(
        `a disable directive suppresses ${rule.name} on ${hidden.file}:${String(line)}. The ` +
          'function would leave the count, or read as a zero, while every series stayed ' +
          'plausible. Remove the directive; the count is not a lint finding to be waived.',
      );
    }
    return found;
  } finally {
    rmSync(copies, { recursive: true, force: true });
  }
}

/**
 * The rule's options as Oxlint resolved them, severity dropped.
 *
 * Read back off `--print-config` rather than kept as a second literal here, so an
 * edit to the config cannot leave a stamp describing the old one.
 *
 * `--no-ignore`, because Oxlint prints a config only where it finds a file to lint,
 * and Stryker's sandbox is a folder `.gitignore` names.
 */
export async function optionsOf(rule: CountingRule): Promise<readonly unknown[]> {
  const config = parsed(rule, await oxlint(rule, ['--print-config', '--no-ignore'])) as {
    rules?: Record<string, unknown>;
    overrides?: unknown[];
  };
  const entry = config.rules?.[rule.name];

  if (entry === undefined) {
    throw new Error(
      `${rule.config} resolved no \`${rule.name}\` rule. The counter has no counting rule, and ` +
        'a hash over its absence would mean nothing.',
    );
  }
  if ((config.overrides ?? []).length > 0) {
    throw new Error(
      `${rule.config} has \`overrides\`, so its options differ by file and no one stamp can ` +
        'describe them.',
    );
  }
  // `[severity, ...options]`, or a bare severity where the rule has no options.
  return Array.isArray(entry) ? (entry as unknown[]).slice(1) : [];
}
