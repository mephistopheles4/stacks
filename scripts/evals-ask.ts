/**
 * The Ask the library evals (docs/commands.md): the 18 cases, each twice, through the Worker's own
 * answer code, with every model call made by `cf ai run` under the owner's `cf` login. Live
 * calls, so outside CI (G21); docs/commands.md states its size and cost.
 *
 *   pnpm evals:ask [--site <dir>] [--out <dir>]
 *
 * Writes the full transcript, reasoning included, to `--out` (default: a folder in the system
 * temp directory, never the repo). Reads the real public build from `--site` (default
 * `packages/site/dist`) and refuses a library built from the fixture vault. The calls go to
 * Workers AI directly, not through an AI Gateway: `cf ai run` has none, and the owner chose the
 * cf login over a gateway (STACKS-13), so no spend limit stands in front of an eval run.
 * `CLOUDFLARE_ACCOUNT_ID`, when set, names the account.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ObsidianAdapter } from '../packages/core/src/adapters/obsidian-adapter.ts';
import { answerQuestion, type TraceEvent } from '../packages/ask/src/answer.ts';
import type { Env } from '../packages/ask/src/env.ts';
import { createLibrarySource } from '../packages/ask/src/library.ts';
import { MODEL } from '../packages/ask/src/limits.ts';
import {
  CASES,
  MEMORY_CASES,
  answerPasses,
  claimsSheet,
  followUpsStandAlone,
  leaksFollowUpMarker,
  looksLikeFixture,
  neuronsSpent,
  summariseTrace,
  toolMismatch,
} from './lib/ask-evals.ts';
import { browserstackRootRefusalsOnDisk, dropBrowserstack } from './lib/browserstack-key.ts';
import { capture, type CallCapture } from './lib/ask-reasoning.ts';
import { unknownOptionRefusal } from './lib/options.ts';
import { REPO_ROOT } from './lib/repo-root.ts';
import { INSTALLED_MANIFEST, pinIn, pinMismatch, uploadEnv, versionIn } from './lib/upload.ts';

const RUNS = 2;

function fail(message: string): never {
  console.error(`\nFAILED: ${message}`);
  process.exit(1);
}
// First, because a run makes live model calls: one that was not asked for costs money.
if (process.argv.includes('--gateway')) {
  fail(
    '--gateway is gone: the evals call Workers AI through the cf login, which has no gateway (STACKS-13)',
  );
}
const optionProblem = unknownOptionRefusal(
  'evals:ask',
  { flags: [], valued: ['--site', '--out'] },
  process.argv.slice(2),
);
if (optionProblem !== undefined) fail(optionProblem);
const keyInRootEnv = browserstackRootRefusalsOnDisk();
if (keyInRootEnv.length > 0) fail(keyInRootEnv.join('\n'));
const flag = (name: string): string | undefined => {
  const at = process.argv.indexOf(name);
  return at < 0 ? undefined : process.argv[at + 1];
};

const site = join(REPO_ROOT, flag('--site') ?? join('packages', 'site', 'dist'));

// The origin is a label: every fetch is answered from the build folder.
const ORIGIN = 'https://evals.invalid';
const fromDisk = (async (input: string | URL | Request) => {
  const url = new URL(
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
  );
  try {
    const body = readFileSync(join(site, url.pathname));
    return new Response(body, { headers: { 'content-type': 'application/json' } });
  } catch {
    return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } });
  }
}) as typeof fetch;
const source = createLibrarySource(ORIGIN, fromDisk);
const library = await source
  .catalogue()
  .catch(() => fail(`${site} holds no readable library.json`));

// The fixture vault is read the way the build reads it, through the adapter (invariant 4).
const fixtureTitles = (
  await new ObsidianAdapter(join(REPO_ROOT, 'fixtures', 'vault')).listBooks()
).map((book) => book.title);
if (fixtureTitles.length === 0) {
  fail(
    'the fixture vault could not be read, so a fixture library cannot be told from the real one',
  );
}
if (looksLikeFixture(library, fixtureTitles)) {
  fail(
    'this library was built from the fixture vault; build the real one first (pnpm stacks build --public)',
  );
}

// The owner's `cf` login: the lockfile's `cf`, behind its pin check, run by its own entry point
// under this Node so no shell reads the request body, from packages/ask so the root .env stays out.
const readIfThere = (file: string): string | undefined =>
  existsSync(file) ? readFileSync(file, 'utf8') : undefined;
const cfRefusal = pinMismatch(
  versionIn(readIfThere(join(REPO_ROOT, ...INSTALLED_MANIFEST))),
  pinIn(readIfThere(join(REPO_ROOT, 'package.json'))),
);
if (cfRefusal !== undefined) fail(cfRefusal);
const CF_ENTRY = join(REPO_ROOT, 'node_modules', 'cf', 'bin', 'cf');
// This script loads no .env, so nothing is dropped as loaded from one.
const cfEnv = uploadEnv(dropBrowserstack(process.env), []);

/** One `cf ai run`, its stdout parsed; its output is never printed, only a fixed failure. */
function cfAiRun(model: string, input: unknown): Promise<unknown> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(
      process.execPath,
      [CF_ENTRY, 'ai', 'run', model, '--body', JSON.stringify(input)],
      { cwd: join(REPO_ROOT, 'packages', 'ask'), env: cfEnv },
    );
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
    child.stderr.resume();
    child.on('error', () => {
      rejectRun(new Error('cf ai run could not start'));
    });
    child.on('close', (code) => {
      if (code !== 0) {
        rejectRun(new Error(`cf ai run exited ${String(code)}`));
        return;
      }
      try {
        resolveRun(JSON.parse(out) as unknown);
      } catch {
        rejectRun(new Error('cf ai run printed something that is not JSON'));
      }
    });
  });
}

/**
 * What each model call's response carried besides its answer, in call order, tagged with the
 * question that made the call. A call that outlives its question's deadline still lands here when
 * it answers, so a case reads its own tag rather than a position in this list.
 */
const captures: { readonly question: number; readonly call: CallCapture }[] = [];
/** The question now being asked, counted from 1. */
let asking = 0;

/** The binding's `run`, through `cf ai run`. The gateway option the Worker passes is not used here. */
const env = {
  AI: {
    run: async (model: string, input: unknown): Promise<unknown> => {
      const question = asking;
      const body = (await cfAiRun(model, input)) as { result?: unknown };
      const out = body.result ?? body;
      // The reasoning stays here, in the eval's own wrapper: the Worker's code is handed the same
      // response and never reads it.
      captures.push({ question, call: capture(out) });
      return out;
    },
  },
  ASK_GATEWAY_ID: 'cf-ai-run',
  ASK_AI_ENABLED: 'true',
  SITE_ORIGIN: ORIGIN,
} as unknown as Env;

console.log(`model: ${MODEL}`);
let passed = 0;
let total = 0;
let tokensIn = 0;
let tokensOut = 0;
let totalNeurons = 0;
let mismatches = 0;
/** Everything each question did, kept whole for reading by hand. */
const transcript: unknown[] = [];
const THOUGHTS_SHOWN = 700;
/** The owner's Thoughts for each book that has them, read once, for the hand check. */
const thoughtsText = new Map<string, string>();
for (const book of library) {
  if (!book.thoughts) continue;
  const paragraphs = await source.thoughts(book);
  if (paragraphs !== undefined) thoughtsText.set(book.id, paragraphs.join(' '));
}

for (const c of [...CASES, ...MEMORY_CASES]) {
  for (let run = 1; run <= RUNS; run += 1) {
    total += 1;
    asking = total;
    const events: TraceEvent[] = [];
    const answered = await answerQuestion(env, source, c.question, undefined, c.history, (event) =>
      events.push(event),
    );
    const trace = summariseTrace(events);
    const calls = captures.filter((c) => c.question === total).map((c) => c.call);
    // The response's own Neurons when every call reported them, else the published rates.
    const spent = neuronsSpent(
      calls.map((call) => call.neurons),
      trace,
    );
    const standAlone = followUpsStandAlone(answered.reply.followUps, library);
    const pilled =
      c.pill === undefined || answered.reply.books.some((b) => b.title.startsWith(c.pill ?? ''));
    const ok =
      answered.reply.mode === 'ai' &&
      answerPasses(c, answered.reply.answer, library) &&
      standAlone &&
      pilled;
    if (ok) passed += 1;
    tokensIn += answered.detail.tokensIn ?? 0;
    tokensOut += answered.detail.tokensOut ?? 0;
    totalNeurons += spent.neurons;
    // A tool mismatch is something to read, never a failure.
    const mismatch = toolMismatch(c.expects, trace.called);
    if (mismatch !== undefined) mismatches += 1;

    console.log(
      `${ok ? 'PASS' : 'FAIL'}  [${answered.reply.mode}] run ${String(run)}  ${c.history === undefined ? '' : '(after Co-Intelligence) '}${c.question}`,
    );
    console.log(
      `      ${String(trace.modelCalls)} model calls, ${String(trace.called.length)} tool calls` +
        ` (${trace.called.join(' > ') || 'none'}), ${String(trace.toolErrors)} tool errors, ${spent.reported ? '' : '~'}${spent.neurons.toFixed(1)} Neurons ${spent.reported ? '(reported)' : '(estimated)'}`,
    );
    console.log(
      `      expected tool: ${c.expects}${mismatch === undefined ? '' : `  <-- READ THIS: ${mismatch}`}`,
    );
    for (const line of trace.lines) console.log(`        ${line}`);
    if (leaksFollowUpMarker(answered.reply.answer))
      console.log('      FAILED: the follow-ups marker is still in the answer');
    for (const [i, c] of calls.entries()) {
      console.log(
        `        reasoning, call ${String(i + 1)}: ${c.reasoning === undefined ? 'none in the response' : `${String(c.reasoning.length)} characters (in the transcript)`}`,
      );
    }
    console.log(`      answer: ${answered.reply.answer}`);
    for (const f of answered.reply.followUps)
      console.log(`      follow-up: ${f}${standAlone ? '' : '  (does not stand alone)'}`);

    // A hand check, not a grade: each claim, and the Thoughts of every book the answer names.
    const sheet = claimsSheet(answered.reply.answer, library, (book) => thoughtsText.get(book.id));
    console.log('      claims to check against the Thoughts:');
    for (const [i, claim] of sheet.claims.entries())
      console.log(`        ${String(i + 1)}. ${claim}`);
    for (const { title, thoughts } of sheet.books) {
      const shown =
        thoughts === undefined
          ? '(none written)'
          : thoughts.slice(0, THOUGHTS_SHOWN) + (thoughts.length > THOUGHTS_SHOWN ? ' ...' : '');
      console.log(`        Thoughts on "${title}": ${shown}`);
    }
    transcript.push({
      question: c.question,
      afterCoIntelligence: c.history !== undefined,
      run,
      ok,
      mode: answered.reply.mode,
      expectedTool: c.expects,
      toolMismatch: mismatch ?? null,
      neurons: spent.neurons,
      neuronsReported: spent.reported,
      events,
      // Per model call, in order: the reasoning the response carried, and the keys it had.
      calls,
      answer: answered.reply.answer,
      followUps: answered.reply.followUps,
      books: answered.reply.books.map((b) => b.title),
      thoughts: Object.fromEntries(sheet.books.map((b) => [b.title, b.thoughts ?? null])),
    });
  }
}

// Outside the repo: a transcript holds the model's reasoning and visitors' words.
const folder = flag('--out') ?? join(tmpdir(), 'stacks-ask-evals');
mkdirSync(folder, { recursive: true });
const file = join(folder, `ask-evals-${new Date().toISOString().replaceAll(':', '-')}.json`);
writeFileSync(file, JSON.stringify(transcript, null, 2));

console.log(
  `\n${String(passed)} of ${String(total)} passed; ${String(tokensIn)} input and ${String(tokensOut)} output tokens in all, ~${totalNeurons.toFixed(0)} Neurons (as the responses reported them where they did)`,
);
console.log(`${String(mismatches)} questions called a different tool than expected: read them.`);
console.log(`Full transcript, every tool result included: ${file}`);
console.log("Record each failure as the check's fault or the answer's on the issue.");
process.exit(passed === total ? 0 : 1);
