/**
 * G77 (`test-hygiene`) — no test races a clock, and no test can hang its worker.
 *
 * Ported from grimoire's `tests/test-hygiene.test.mjs` (GRIM-491, GRIM-468),
 * whose ~25 flaky tests came down to the shapes refused here. It reads every
 * tracked test file, setup file and `gates/` helper as a TypeScript syntax tree,
 * not as text, so a call written inside a string (release-age's planted
 * programs) is data and not a call. It refuses:
 *
 * 1. **A timer**: `setTimeout`, `setInterval` or `setImmediate` by name, or
 *    reached through `globalThis`, `window`, `global` or `self`; the `timers`
 *    module; `AbortSignal.timeout`; `Atomics.wait`; `scheduler.wait`. A
 *    made-up clock's property of the same name (`{ setTimeout: fake }`) is
 *    not a timer.
 * 2. **A stopwatch**: `performance.now`, `hrtime`, or `Date.now` handed on
 *    uncalled.
 * 3. **An elapsed-time bound**: a difference with `Date.now()` on one side.
 * 4. **A deadline of the test's own**: `vi.waitFor` or `vi.waitUntil`. The
 *    shared `until` takes no time from its caller.
 * 5. **A short limit, or none**: a numeric `timeout` under 60 s in options
 *    passed to a call (a tally's `timeout` count is not one), a numeric
 *    test or hook limit under 60 s, and a `spawnSync`, `execFileSync` or
 *    `execSync` whose options are not written out with a `timeout`.
 * 6. **A copy of the kit**: a declaration named `until`, `growthRatio` or
 *    `HANG_MS`.
 *
 * `gates/test-kit.ts` is the one file allowed all of it; this file, which has to
 * spell the patterns out, is not scanned either. The kit is where a test
 * takes a wait or a growth ratio from.
 *
 * ⚠️ **No comment lifts a rule, and there is no exception list.** An exception
 * an author can grant themselves gets used: grimoire's ~80 excusing comments
 * included one that failed. A case none of CONTRIBUTING.md's alternatives
 * fits goes to the owner by name.
 *
 * ⚠️ **What a syntax scan cannot see**, audited by hand: a timer in an
 * imported product module (the product may wait; a test must not race it);
 * a short time handed to the product as a setting (`createLibrarySource`'s
 * 20 ms only delays, so it races nothing); a name built at run time; a wait
 * inside a program a test writes as a string; and a count of event-loop turns
 * standing in for a wait.
 *
 * See docs/gates.md, row G77 (test-hygiene).
 */
import * as ts from 'typescript/ast';
import { API } from 'typescript/sync';
import { afterAll, describe, expect, it } from 'vitest';
import { readRepoFile, trackedFiles } from './repo.ts';

const KIT = 'gates/test-kit.ts';
const SELF = 'gates/test-hygiene.test.ts';
const LIMIT_MS = 60_000;

const TIMERS = new Set(['setTimeout', 'setInterval', 'setImmediate']);
const GLOBALS = new Set(['globalThis', 'window', 'global', 'self']);
const SPAWNS = new Set(['spawnSync', 'execFileSync', 'execSync']);
const KIT_NAMES = new Set(['until', 'growthRatio', 'HANG_MS']);
const LIMITED = new Set([
  'it',
  'test',
  'describe',
  'beforeAll',
  'beforeEach',
  'afterAll',
  'afterEach',
]);

/** The file set: every test, every setup file and every `gates/` helper. */
function scanned(): string[] {
  return trackedFiles().filter(
    (path) =>
      path !== KIT &&
      path !== SELF &&
      (path.endsWith('.test.ts') ||
        path.endsWith('.setup.ts') ||
        (path.startsWith('gates/') && path.endsWith('.ts'))),
  );
}

const nameOf = (node: ts.Node): string | undefined =>
  ts.isIdentifier(node)
    ? node.text
    : ts.isPropertyAccessExpression(node)
      ? node.name.text
      : undefined;

/** `a.b`, as text, when both sides are plain names. */
function dotted(node: ts.Node): string | undefined {
  if (!ts.isPropertyAccessExpression(node) || !ts.isIdentifier(node.expression)) return undefined;
  return `${node.expression.text}.${node.name.text}`;
}

/** An identifier that names something, rather than referring to it. */
function isDeclaredName(node: ts.Identifier): boolean {
  const parent = node.parent;
  return (
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    (ts.isPropertyAssignment(parent) && parent.name === node) ||
    (ts.isMethodDeclaration(parent) && parent.name === node) ||
    (ts.isPropertySignatureDeclaration(parent) && parent.name === node) ||
    (ts.isPropertyDeclaration(parent) && parent.name === node)
  );
}

const isDateNowCall = (node: ts.Node): boolean =>
  ts.isCallExpression(node) && dotted(node.expression) === 'Date.now';

function numeric(node: ts.Node | undefined): number | undefined {
  return node !== undefined && ts.isNumericLiteral(node)
    ? Number(node.text.replace(/_/g, ''))
    : undefined;
}

/** One TypeScript process for the whole file: TypeScript 7 parses in a child, not in here. */
const parser = new API();
afterAll(() => {
  parser.close();
});

/** Every rule this file breaks, as `<line>: <rule>`. */
function findings(path: string, source: string): string[] {
  using parsed = parser.createSourceFile(path, source);
  const file = parsed.sourceFile;
  const found: string[] = [];
  const at = (node: ts.Node, rule: string): void => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
    found.push(`${String(line + 1)}: ${rule}`);
  };

  const visit = (node: ts.Node): void => {
    // 1. A timer.
    if (ts.isIdentifier(node) && TIMERS.has(node.text) && !isDeclaredName(node)) {
      at(node, `a timer (${node.text})`);
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      TIMERS.has(node.name.text) &&
      ts.isIdentifier(node.expression) &&
      GLOBALS.has(node.expression.text)
    ) {
      at(node, `a timer (${node.expression.text}.${node.name.text})`);
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      /^(node:)?timers(\/promises)?$/.test(node.moduleSpecifier.text)
    ) {
      at(node, 'a timer (the timers module)');
    }
    const name = dotted(node);
    if (name === 'AbortSignal.timeout' || name === 'Atomics.wait' || name === 'scheduler.wait') {
      at(node, `a timer (${name})`);
    }

    // 2. A stopwatch.
    if (name === 'performance.now' || name === 'process.hrtime') at(node, `a stopwatch (${name})`);
    if (ts.isIdentifier(node) && node.text === 'hrtime' && !isDeclaredName(node)) {
      at(node, 'a stopwatch (hrtime)');
    }
    if (
      name === 'Date.now' &&
      !(ts.isCallExpression(node.parent) && node.parent.expression === node)
    ) {
      at(node, 'a stopwatch (Date.now handed on)');
    }

    // 3. An elapsed-time bound.
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.MinusToken &&
      (isDateNowCall(node.left) || isDateNowCall(node.right))
    ) {
      at(node, 'an elapsed-time bound (a difference with Date.now())');
    }

    // 4. A deadline of the test's own.
    if (name === 'vi.waitFor' || name === 'vi.waitUntil') {
      at(node, `a deadline of its own (${name}; use until from gates/test-kit.ts)`);
    }

    // 5. A short limit, or none.
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'timeout' &&
      ts.isCallExpression(node.parent.parent) &&
      (numeric(node.initializer) ?? LIMIT_MS) < LIMIT_MS
    ) {
      at(node, 'a timeout under 60 s');
    }
    if (ts.isCallExpression(node)) {
      const callee = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.expression
        : node.expression;
      const limited = nameOf(callee);
      if (limited !== undefined && LIMITED.has(limited)) {
        const limit = node.arguments.map(numeric).find((value) => value !== undefined);
        if (limit !== undefined && limit < LIMIT_MS) at(node, 'a test limit under 60 s');
      }
      const spawn = nameOf(node.expression);
      if (spawn !== undefined && SPAWNS.has(spawn)) {
        const options = node.arguments.find(ts.isObjectLiteralExpression);
        const timed = options?.properties.some(
          (p) =>
            (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) &&
            ts.isIdentifier(p.name) &&
            p.name.text === 'timeout',
        );
        if (timed !== true) at(node, `a sync child with no timeout (${spawn})`);
      }
    }

    // 6. A copy of the kit.
    if (
      (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) &&
      node.name !== undefined &&
      ts.isIdentifier(node.name) &&
      KIT_NAMES.has(node.name.text)
    ) {
      at(node, `a copy of the kit (${node.name.text})`);
    }

    node.forEachChild(visit);
  };
  visit(file);
  return found;
}

describe('G77 — test-hygiene', () => {
  it('finds no rule broken in any test, setup file or gates helper', () => {
    const files = scanned();
    // Vacuity: the scan reached the suite, not an empty list.
    expect(files.length).toBeGreaterThan(200);
    const broken = files.flatMap((path) =>
      findings(path, readRepoFile(path)).map((finding) => `${path}:${finding}`),
    );
    expect(broken).toEqual([]);
  });

  it.each([
    ['a timer', 'await new Promise((r) => setTimeout(r, 20));', 'a timer (setTimeout)'],
    [
      'a timer through a global',
      'globalThis.setInterval(f, 1);',
      'a timer (globalThis.setInterval)',
    ],
    ['the timers module', "import timers from 'node:timers/promises';", 'the timers module'],
    ['a signal deadline', 'fetch(u, { signal: AbortSignal.timeout(5) });', 'AbortSignal.timeout'],
    ['a stopwatch', 'const t = performance.now();', 'a stopwatch (performance.now)'],
    ['a clock handed on', 'run(Date.now);', 'Date.now handed on'],
    ['an elapsed bound', 'expect(Date.now() - start).toBeLessThan(100);', 'an elapsed-time bound'],
    ['a deadline of its own', 'await vi.waitFor(() => check());', 'a deadline of its own'],
    ['a short timeout', 'await thing({ timeout: 2_000 });', 'a timeout under 60 s'],
    ['a short test limit', "it('x', () => {}, 5_000);", 'a test limit under 60 s'],
    ['a sync child', "spawnSync('git', ['status'], { cwd });", 'a sync child with no timeout'],
    ['a sync child, options hidden', "execFileSync('git', args, options);", 'a sync child'],
    ['a copy of the kit', 'const until = (f) => f();', 'a copy of the kit (until)'],
  ])('refuses %s', (_name, code, rule) => {
    const found = findings('planted.test.ts', code);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(rule);
  });

  it('names the line, counted in characters', () => {
    expect(findings('planted.test.ts', "const é = '→';\nrun(Date.now);")[0]).toMatch(/^2: /);
  });

  it.each([
    ['a made-up clock', 'const clock = { setTimeout: (run) => run() };'],
    ['a fake clock read', 'vi.setSystemTime(0); const at = Date.now();'],
    ['a timed sync child', "execFileSync('git', args, { cwd, timeout: 60_000 });"],
    ['a call written as data', "const program = `spawnSync('cf', ['deploy']);`;"],
    ['a spied deadline, named as a string', "vi.spyOn(AbortSignal, 'timeout');"],
    ['a long limit', "describe('x', { timeout: 120_000 }, () => {});"],
    ['a tally', 'const tally = { killed: 1, timeout: 1 };'],
  ])('allows %s', (_name, code) => {
    expect(findings('planted.test.ts', code)).toEqual([]);
  });
});
