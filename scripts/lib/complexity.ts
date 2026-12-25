/**
 * Cyclomatic complexity over a declared population, as four counts.
 *
 * **The counting rule is Oxlint's `complexity`, not this repo's.** A hand-rolled
 * walk was written first (`prototype/complexity-walk`) and is kept as the
 * prototype only: two counters that disagree by one on `parseNote` is the drift
 * this design refuses, and Oxlint's is one somebody else maintains. It counted
 * every function in this tree exactly as ESLint's did when it took over (ADR-0268).
 * What lives here is the population rule, the roll-up, and the translation from
 * a lint report into numbers — no counting of its own.
 *
 * **Four counts, never a ratio.** The prototype put every candidate statistic
 * through two games on this repo's worst function — a mechanical three-way
 * split, and thirty trivial functions appended beside it — and no ratio
 * survived both. Read side by side the raw counts hide neither: dilution is
 * *functions and mass up by the same amount and nothing else moving*; a split is
 * *functions up, mass flat, max down*. So the record carries counts and the page
 * derives shares. See docs/gates.md, "Trends".
 *
 * **Pure where it can be, with the disk and Oxlint at the edge** (`oxlint-report.ts`).
 * `populationOf` and `countsFrom` take what they need and touch nothing, which
 * is what lets the spec exercise the roll-up's arithmetic against synthetic
 * functions instead of against whatever this tree happens to contain today.
 * `scope-check.ts`'s split, for `scope-check.ts`'s reason.
 */

import { relative, resolve, sep } from 'node:path';
import { globToRegExp, type Scope } from './mutation-score.ts';
import { findingsOf, optionsOf, type CountingRule, type RuleFinding } from './oxlint-report.ts';
import { REPO_ROOT } from './repo-root.ts';

/**
 * McCabe's own upper bound for a module, from the 1976 paper.
 *
 * ⚠️ **A sourced constant inside a measure's definition, and not a threshold.**
 * Nothing goes red when a function crosses it: `complexity-mass-over-10` is a
 * number to watch move, and the only teeth in this rollout are the per-scope
 * cap, which is derived from the repo's own history rather than from a
 * published figure.
 */
export const MCCABE_CUT = 10;

/**
 * What kind of function-shaped node a count belongs to.
 *
 * ⚠️ **Derived from the message text, because Oxlint's JSON offers it no other
 * way.** The inventory fixture holds **every label this rule can render**,
 * decorated forms included, so a wording change goes red rather than silently
 * reclassifying. The label calls some kinds a plain `function`, and those
 * are read off the source instead; see `kindOf`.
 *
 * `unknown` is the exception and cannot be fixtured: no construct produces it
 * today, because it exists for the label a *future* Oxlint renders for a node
 * kind that does not exist yet. It is a value and not a throw on purpose — an
 * unrecognised label costs the pre-commit print its grouping and costs the four
 * counts nothing, so failing the run over one would be the larger bug.
 *
 * `class-field-initialiser` and `static-block` are the two the rule scores as
 * **implicit functions** — the roll-up counts them, which is why they are named
 * here rather than folded into `unknown`. They are also the two with no
 * counterpart in an Istanbul `fnMap`, which is what the pre-commit CRAP print
 * needs them for.
 */
export type FunctionKind =
  | 'function'
  | 'arrow'
  | 'method'
  | 'constructor'
  | 'getter'
  | 'setter'
  | 'class-field-initialiser'
  | 'static-block'
  | 'unknown';

/** One function, as the rule scored it. */
export interface PerFunction {
  /** Repo-relative, POSIX separators — the same spelling `stryker.scopes.json` uses. */
  file: string;
  /**
   * Where the function sits, 1-based.
   *
   * ⚠️ **The whole node, and a method's starts at its parameter list**, after its
   * name, because that is the function node inside a method. So a consumer joining
   * another tool's ranges joins on the start line and uses the column as a tiebreak.
   */
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  /** The rendered label, verbatim: ``function `parseNote` ``, `class static block`. */
  label: string;
  kind: FunctionKind;
  /** The identifier the label quotes, absent where the function is anonymous. */
  name?: string;
  complexity: number;
}

/** One population's four counts. */
export interface Counts {
  /** Functions counted — the denominator the other three are read against. */
  functions: number;
  /** Σ cyclomatic complexity over those functions. */
  mass: number;
  /** Σ complexity over functions above `MCCABE_CUT`. */
  massOver10: number;
  /** The largest single function's complexity. */
  max: number;
}

/**
 * The rule's message: `<label> has a complexity of <n>. Maximum allowed is <max>.`
 *
 * Anchored on the literal spans either side of the two numbers, so the label may
 * contain anything — including the backticks around a function's name — without
 * the number moving.
 */
const MESSAGE = /^(.+) has a complexity of (\d+)\. Maximum allowed is \d+\.$/;

/** The quoted identifier in a label, where there is one. */
const QUOTED = /`([^`]*)`/;

/** The rule this counter reads, and the only one its config enables. */
const CYCLOMATIC: CountingRule = {
  config: 'oxlint.complexity.json',
  name: 'complexity',
  code: 'eslint(complexity)',
};

/**
 * Label to kind.
 *
 * **Substring tests rather than prefixes.** The
 * rule prepends modifiers — `async function`, `static method`, `generator
 * function` — so a prefix match would drop every decorated form into `unknown`.
 */
const KINDS: readonly (readonly [string, FunctionKind])[] = [
  ['class field initializer', 'class-field-initialiser'],
  ['class static block', 'static-block'],
  ['constructor', 'constructor'],
  ['getter', 'getter'],
  ['setter', 'setter'],
  ['method', 'method'],
  ['function', 'function'],
];

/** A function written with the keyword, which neither an arrow nor a method is. */
const FUNCTION_KEYWORD = /^(?:async\s+)?function\b/;

/**
 * ⚠️ **The label says `function` for an arrow and for an object literal's
 * methods**, so those two are told apart by the source: neither is written with
 * the keyword, and only the method has a name. An object's getters and setters
 * read as methods, one with a computed name reads as an arrow, and an arrow that
 * is a property's value reads as a method. That costs the
 * print a word and no count anything: the only kinds a count turns on are the two
 * implicit ones.
 *
 * The quoted name is taken out before the test, or a function called `getterOf`
 * would read as a getter.
 */
function kindOf(label: string, text: string): FunctionKind {
  const words = label.replace(QUOTED, '');
  const kind = KINDS.find(([needle]) => words.includes(needle))?.[1] ?? 'unknown';
  if (kind !== 'function' || FUNCTION_KEYWORD.test(text)) return kind;
  return QUOTED.test(label) ? 'method' : 'arrow';
}

/**
 * An overload, an abstract method or a `declare function`: a signature with no body.
 *
 * ⚠️ **Oxlint scores each one 1, and ESLint never counted them.** They hold no
 * branch and run nothing, so counting them would let a type annotation add
 * functions to a scope. A signature's source runs to its semicolon, which
 * Prettier makes sure is there; a body never ends in one.
 */
function isSignature(text: string): boolean {
  return text.endsWith(';');
}

/**
 * A repo-relative POSIX path, whatever the platform handed us.
 *
 * **Exported for the cognitive counter**, which spells a `file` field to the
 * same contract and would otherwise hold a byte-identical copy. The two
 * counters keep separate Oxlint *configs* on purpose — one rule per report, so
 * no count depends on a filter — and that discipline says nothing about a path
 * helper. Two spellings of one path is what G24 exists about, one layer down.
 */
export function relativeTo(root: string, path: string): string {
  return relative(root, path).split(sep).join('/');
}

/**
 * One population: a scope's glob, minus `*.test.ts`. **Nothing else is read.**
 *
 * ⚠️ **`exclusions` are deliberately not applied, and neither is
 * `excludedDirectories`.** Every exclusion mechanism in `stryker.scopes.json` is
 * about *oracle reach* — whether an in-process test can see a mutant — which
 * says nothing about a static measure of the source. Applying them would drop
 * `packages/site/src/shelf` from 385 functions to 113 and `packages/cli/src`
 * from 26 to **three**, so a scope could shed nine tenths of its complexity by
 * gaining a browser-only file.
 *
 * ⚠️ **The one caller that inverts this is the pre-commit CRAP print**, which
 * applies exclusions for the reason each entry's mechanism names: a CRAP score
 * for a file whose only oracle is a browser would be a fact about Vitest's
 * reach and not about the code. It filters them itself rather than passing a
 * flag here — the two rules are opposite and both are worth reading in full at
 * the place they apply.
 *
 * The `*.test.ts` drop happens here and is idempotent, so this is correct
 * whether it is handed `sourceFiles()` (which has already dropped them) or a
 * raw walk. Keeping it here is what stops the population rule from leaking into
 * `emit-metrics.ts`, which no in-process oracle reaches.
 */
export function populationOf(scope: Scope, files: readonly string[]): string[] {
  const match = globToRegExp(scope.glob);
  return files.filter((file) => match.test(file) && !file.endsWith('.test.ts')).sort();
}

/**
 * Every function in the given files, as the rule scores them.
 *
 * **Takes an explicit file list and knows nothing about globs**, so the
 * pre-commit hook can hand it the files a commit touches and get the same
 * numbers the series are built from — one counter, one config, two callers.
 *
 * ⚠️ **Throws rather than under-counting.** `findingsOf` refuses a file that did
 * not parse, a file Oxlint did not lint, and a function a disable directive hides
 * (#244); this refuses a message whose number will not read. Each would otherwise
 * look like a file with fewer functions, and none is detectable after the fact. An
 * *unused* directive hides nothing and is not a refusal.
 *
 * The caller decides what a broken step means; for the emitter that is
 * `RunFacts.failed`, and for the pre-commit print a diagnostic and exit 0.
 */
export async function complexityOf(files: readonly string[]): Promise<PerFunction[]> {
  const findings = await findingsOf(CYCLOMATIC, files);
  return findings.filter(({ text }) => !isSignature(text)).map(functionOf);
}

/** One finding read as a function, or a throw where its message will not read. */
export function functionOf(finding: RuleFinding): PerFunction {
  const parsed = MESSAGE.exec(finding.message);
  if (parsed === null) {
    throw new Error(
      `unreadable complexity message on ${finding.file}:${String(finding.line)} — ` +
        `${finding.message}. The rule's message template is an input to the count; pin a ` +
        'different Oxlint version or update the parse, but do not let a function count as zero.',
    );
  }

  const label = parsed[1] ?? '';
  const name = QUOTED.exec(label)?.[1];
  return {
    file: relativeTo(REPO_ROOT, resolve(REPO_ROOT, finding.file)),
    line: finding.line,
    column: finding.column,
    endLine: finding.endLine,
    endColumn: finding.endColumn,
    label,
    kind: kindOf(label, finding.text),
    ...(name === undefined ? {} : { name }),
    complexity: Number(parsed[2]),
  };
}

/**
 * The four counts over a set of functions, or **no facts** where there are none.
 *
 * ⚠️ **`null`, never zeros.** A population that yields no function has not
 * measured a repository with no complexity in it — something is wrong with the
 * declaration, or with the walk. `0` is a legal value for `complexity-max` in a
 * scope of trivial functions, so a zeroed record would be indistinguishable
 * from a real one. The caller decides what the absence means: the emitter puts
 * **all four** series into `RunFacts.failed`, so the families are omitted and
 * `run_ok` is `0`. `ScopeScore.score`'s rule, for `ScopeScore.score`'s reason.
 */
export function countsFrom(functions: readonly PerFunction[]): Counts | null {
  if (functions.length === 0) return null;

  let mass = 0;
  let massOver10 = 0;
  let max = 0;

  for (const entry of functions) {
    mass += entry.complexity;
    if (entry.complexity > MCCABE_CUT) massOver10 += entry.complexity;
    if (entry.complexity > max) max = entry.complexity;
  }
  return { functions: functions.length, mass, massOver10, max };
}

/**
 * One declared scope's four counts, or `null` for a population with no function.
 *
 * The whole of what the emitter needs, once per scope. `files` is the tree —
 * `sourceFiles()` from `scope-check.ts`, walked once and handed to every scope,
 * rather than nine walks.
 */
export async function countPopulation(
  scope: Scope,
  files: readonly string[],
): Promise<Counts | null> {
  const population = populationOf(scope, files);
  if (population.length === 0) return null;
  return countsFrom(await complexityOf(population));
}

/**
 * What the inventory fixture must produce, and the assertion half of it.
 *
 * Every counted construct and every function-shaped node appears in
 * `fixtures/complexity/inventory.ts` at least once; this is what the rule is
 * expected to say about each. **Total, not sampled** — an un-sampled construct
 * is precisely the change that would otherwise move every series at once and
 * read as a code change.
 *
 * ⚠️ **Exported because `fixtureHashOf` digests it**, labels included, alongside the
 * resolved rule options: these numbers are what "a different counting rule" means.
 */
export const INVENTORY = {
  file: 'fixtures/complexity/inventory.ts',
  /** Label and expected complexity, one per function-shaped node in the fixture. */
  functions: [
    { label: 'function `declaration`', kind: 'function', complexity: 6 },
    { label: 'function `loops`', kind: 'function', complexity: 6 },
    { label: 'function `switchAndCatch`', kind: 'function', complexity: 4 },
    { label: 'function `logicalAssignment`', kind: 'function', complexity: 4 },
    { label: 'function `optionalChain`', kind: 'function', complexity: 4 },
    { label: 'function `defaults`', kind: 'function', complexity: 3 },
    { label: 'function `overTheCut`', kind: 'function', complexity: 13 },
    // ⚠️ Added for the *cognitive* counter and counted here because it is a
    // function in the same fixture. Six nested `if`s: cyclomatic 7 against a
    // cognitive 21, which is the divergence both series exist to carry. See
    // `COGNITIVE_INVENTORY`.
    { label: 'function `deeplyNested`', kind: 'function', complexity: 7 },
    { label: 'function `namedExpression`', kind: 'function', complexity: 2 },
    { label: 'function', kind: 'arrow', complexity: 2 },
    { label: 'async function `asyncDeclaration`', kind: 'function', complexity: 2 },
    { label: 'generator function `generatorDeclaration`', kind: 'function', complexity: 2 },
    { label: 'async function', kind: 'arrow', complexity: 2 },
    { label: 'function `outer`', kind: 'function', complexity: 2 },
    { label: 'function', kind: 'arrow', complexity: 2 },
    { label: 'class field initializer', kind: 'class-field-initialiser', complexity: 2 },
    { label: 'class static block', kind: 'static-block', complexity: 1 },
    { label: 'constructor `constructor`', kind: 'constructor', complexity: 2 },
    { label: 'method `method`', kind: 'method', complexity: 3 },
    { label: 'static method `make`', kind: 'method', complexity: 2 },
    { label: 'getter `value`', kind: 'getter', complexity: 2 },
    { label: 'setter `value`', kind: 'setter', complexity: 2 },
  ],
  /** The roll-up over the list above. Written out rather than derived: two ways of saying it. */
  counts: { functions: 22, mass: 75, massOver10: 13, max: 13 },
} as const;

/**
 * Everything that decides what a count *means*, as the cap hashes it.
 *
 * ⚠️ **The rule options are read back off the config Oxlint actually resolved,
 * never kept as a second literal here.** A copy in TypeScript is the one input
 * the hash cannot see: edit `oxlint.complexity.json` to `max: 5` and a constant
 * would go on hashing the old value, so every cap would be compared across two
 * different counting rules and nothing would say so. It is `RunFacts.configHash`'s
 * rule one layer over — stamp the configuration you loaded, not the one you were
 * handed.
 *
 * **No tool version is an input**, since
 * [#341](https://github.com/mephistopheles4/stacks/issues/341): a version is not a
 * behaviour, and the `inventory` is what stands for behaviour.
 */
export interface CounterInputs {
  /**
   * The resolved rule's **options**, severity dropped: `[{ max: 0, variant: 'classic' }]`.
   *
   * ⚠️ **Severity is excluded deliberately, and it is the one judgement in this
   * object.** At `max: 0` every function reports whether the rule is set to
   * `warn` or `error`, so severity cannot move a single count — and hashing it
   * would make `warn` → `error` refuse every record on the deploy path while
   * the numbers either side were identical. That is `configHashOf`'s
   * `SCORE_NEUTRAL_OPTIONS` applied to a different config: hash what changes the
   * number, and nothing else. It is also what ADR-0067 asks for.
   */
  ruleOptions: readonly unknown[];
  inventory: typeof INVENTORY;
}

export async function counterInputs(): Promise<CounterInputs> {
  return { ruleOptions: await optionsOf(CYCLOMATIC), inventory: INVENTORY };
}
