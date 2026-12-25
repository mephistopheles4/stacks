/**
 * The total-inventory fixture: every construct Oxlint's `complexity` rule
 * counts, and every function-shaped node the roll-up must see as a function,
 * each at least once.
 *
 * **This file is read by a counter and executed by nothing.** Its expected
 * per-function totals live in `scripts/lib/complexity.ts` as `INVENTORY`, and
 * `scripts/lib/complexity.test.ts` holds the two to each other. That is what
 * makes an Oxlint upgrade which changes the count **red** instead of a quiet
 * movement of every series at once.
 *
 * ⚠️ **It lives under `fixtures/` and not beside its spec, and the placement is
 * load-bearing.** A `.ts` file under `scripts/` is matched by `scripts/**\/*.ts`,
 * which is both a declared Stryker scope and a complexity population — so the
 * fixture would be counted into the very `scripts` series it exists to pin, and
 * every edit to it would move that series. `fixtures/` is in none of
 * `scope-check.ts`'s `SOURCE_ROOTS`, in no scope glob, and outside
 * `tsconfig.json`'s `include`. Nothing here is typechecked; keep it valid
 * TypeScript anyway, for the reader.
 *
 * ⚠️ **Total, not sampled** — an un-sampled construct is exactly the silent
 * change this fixture exists to catch. Adding a construct to the rule means
 * adding it here. Every function below carries its arithmetic in a comment;
 * the comment is the derivation and `INVENTORY` is the assertion.
 */

// ── Branch constructs ───────────────────────────────────────────────────────

/**
 * Signatures with no body, which must not be counted: Oxlint scores each 1, and
 * the counter drops it. None has a row in either table. The third kind is the
 * overload of `defaults` below.
 */
export declare function ambient(a: string): { x: number };

export abstract class Unwritten {
  abstract unwritten(a: string): number;
}

/** `if`, `?:`, `&&`, `||`, `??`. 1 + 5 = 6. */
export function declaration(a: number, b: number): number {
  if (a > 0) return 1; // +1  if
  const t = a > b ? 1 : 2; // +1  ?:
  const u = a && b; // +1  &&
  const v = a || b; // +1  ||
  const w = a ?? b; // +1  ??
  return t + u + v + w;
}

/** Every loop kind: `for`, `for-in`, `for-of`, `while`, `do-while`. 1 + 5 = 6. */
export function loops(items: number[], record: Record<string, number>): number {
  let total = 0;
  for (let i = 0; i < items.length; i += 1) total += 1; // +1  for
  for (const key in record) total += 1; // +1  for-in
  for (const item of items) total += 1; // +1  for-of
  while (total < 10) total += 1; // +1  while
  do total += 1;
  while (total < 20); // +1  do-while
  return total;
}

/**
 * `case` and `catch`. 1 + 3 = 4.
 *
 * **Two cases, not three.** Under `variant: 'classic'` each `case` carrying a
 * test is a branch and the `switch` itself is not; `default` has no test and
 * counts nothing. Under `modified` the whole statement would count once
 * regardless — which is the clause the variant pin exists to hold still.
 */
export function switchAndCatch(kind: string): number {
  switch (kind) {
    case 'a':
      return 1; // +1  case
    case 'b':
      return 2; // +1  case
    default:
      break; // +0  no test
  }
  try {
    return 3;
  } catch {
    return 4; // +1  catch
  }
}

/** The three logical assignment forms. 1 + 3 = 4. */
export function logicalAssignment(seed: number): number {
  let value: number | null = seed;
  value &&= 2; // +1  &&=
  value ||= 3; // +1  ||=
  value ??= 4; // +1  ??=
  return value;
}

/**
 * Optional chaining. 1 + 3 = 4.
 *
 * **Every link, not every chain** — `?.a`, `?.b` and `?.()` are three branches
 * in one expression. This is the clause the prototype's hand-rolled walk did
 * not have, and the one that moved `parseNote` from 11 to 12.
 */
export function optionalChain(input?: { a?: { b?: () => number } }): number | undefined {
  return input?.a?.b?.(); // +3  three links
}

/**
 * Defaults, in a parameter and in a destructuring pattern. 1 + 2 = 3.
 *
 * A default is an implicit branch (ESLint PR #18152, in v9.0.0). Both shapes
 * are `AssignmentPattern` to the rule, which is why one of each is here.
 */
export function defaults(first: number | undefined, options: { second?: number }): number;
export function defaults(first = 1, { second = 2 }: { second?: number }): number {
  return first + second; // +1 parameter default, +1 destructuring default
}

/** Above McCabe's cut, so the roll-up's `mass-over-10` has something to hold. 1 + 12 = 13. */
export function overTheCut(n: number): number {
  let total = 0;
  if (n === 1) total += 1;
  if (n === 2) total += 1;
  if (n === 3) total += 1;
  if (n === 4) total += 1;
  if (n === 5) total += 1;
  if (n === 6) total += 1;
  if (n === 7) total += 1;
  if (n === 8) total += 1;
  if (n === 9) total += 1;
  if (n === 10) total += 1;
  if (n === 11) total += 1;
  if (n === 12) total += 1;
  return total;
}

/**
 * Nesting, which is the whole of what cognitive complexity adds. Cyclomatic
 * 1 + 6 = 7; cognitive **21**.
 *
 * ⚠️ **This function exists for the cognitive counter and it is the pair to
 * `overTheCut`, not a duplicate of it.** Read the two side by side and the
 * split signature is the fixture rather than a claim about it: `overTheCut` is
 * twelve *flat* `if`s — cyclomatic 13, cognitive 12, the two measures agreeing
 * — while this one is six *nested* `if`s and scores cyclomatic 7 against
 * cognitive 21. Half the branches, nearly twice the cognitive score.
 *
 * Cognitive complexity charges each `if` its own nesting depth: `+1, +2, +3,
 * +4, +5, +6` = 21. That increment is the one construct with no cyclomatic
 * counterpart at all, and it is why the two series are published side by side
 * rather than one instead of the other — see ADR-0073.
 *
 * ⚠️ **It is also the only function here that exceeds the cut**, so without it
 * `cognitive-mass-over-15` would be pinned by nothing: every other function in
 * this file scores 12 or less, and a fixture whose over-the-cut total is zero
 * cannot tell a working count from one that never fires. `overTheCut` does the
 * same job for `complexity-mass-over-10` and stops short of 15 on the cognitive
 * side, which is what makes a second function necessary rather than a wider one.
 */
export function deeplyNested(a: boolean, b: boolean, c: boolean, d: boolean, e: boolean, f: boolean): number {
  if (a) {
    // +1  nesting 0
    if (b) {
      // +2  nesting 1
      if (c) {
        // +3  nesting 2
        if (d) {
          // +4  nesting 3
          if (e) {
            // +5  nesting 4
            if (f) {
              // +6  nesting 5
              return 6;
            }
          }
        }
      }
    }
  }
  return 0;
}

// ── Function-shaped nodes ───────────────────────────────────────────────────

/** A function expression. 1 + 1 = 2. */
export const expression = function namedExpression(flag: boolean): number {
  return flag ? 1 : 2; // +1
};

/** An arrow function. 1 + 1 = 2. */
export const arrow = (flag: boolean): number => (flag ? 1 : 2); // +1

/**
 * The decorated labels, which are why the kind lookup matches substrings.
 *
 * Oxlint prepends modifiers to a function's rendered name — `async function`,
 * `generator function`, `static method` — and a prefix match would drop them into
 * `unknown`. An arrow is labelled `function` too, and the counter tells it apart
 * by its source. Nothing here is about counting; these exist so that lookup is exercised rather than asserted.
 */
export async function asyncDeclaration(flag: boolean): Promise<number> {
  return flag ? 1 : 2; // +1
}

export function* generatorDeclaration(flag: boolean): Generator<number> {
  yield flag ? 1 : 2; // +1
}

export const asyncArrow = async (flag: boolean): Promise<number> => (flag ? 1 : 2); // +1

/**
 * Nesting: a nested function's branches never count toward its parent.
 *
 * Two functions, 2 each — never one function of 3.
 */
export function outer(flag: boolean): number {
  const inner = (x: boolean): number => (x ? 1 : 2); // +1, its own scope
  return flag ? inner(flag) : 0; // +1
}

/** A method, a constructor, an accessor pair, a field initialiser and a static block. */
export class Inventory {
  /** A class field initialiser — an implicit function to Oxlint. 1 + 1 = 2. */
  readonly seed: number = Number.isFinite(1) ? 1 : 2; // +1

  static registered: boolean; // no initialiser, so no implicit function

  /** A class static block — an implicit function to Oxlint. 1 + 0 = 1. */
  static {
    Inventory.registered = true;
  }

  #count: number;

  /** A constructor. 1 + 1 = 2. */
  constructor(count: number) {
    this.#count = count > 0 ? count : 0; // +1
  }

  /** A method. 1 + 2 = 3. */
  method(flag: boolean): number {
    return flag && this.#count ? 1 : 0; // +1 &&, +1 ?:
  }

  /** A static method — `Static method 'x'`, another decorated label. 1 + 1 = 2. */
  static make(count: number): Inventory {
    return new Inventory(count > 0 ? count : 0); // +1
  }

  /** A getter. 1 + 1 = 2. */
  get value(): number {
    return this.#count > 0 ? this.#count : 0; // +1
  }

  /** A setter. 1 + 1 = 2. */
  set value(next: number) {
    this.#count = next ?? 0; // +1 ??
  }
}
