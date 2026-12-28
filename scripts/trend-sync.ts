/**
 * The trend page's sync, in its two halves.
 *
 *     pnpm trend:sync [--rebuild]        on the computer, by hand
 *     trend-sync.ts --in-container       one round, every six hours, by itself
 *
 * CI writes a durable record on the orphan `metrics` and `survivors` branches.
 * The `stacks-sync` container fetches them, rebuilds the local Prometheus store
 * from them and goes back to sleep. It starts whenever the page's other two
 * containers start, so nobody types a command to see last night's numbers. See
 * docs/commands.md, "`pnpm trend:sync`".
 *
 * **What syncs has to show when it last worked, on the page itself.** A scheduled
 * thing can stop with nobody noticing
 * ([ADR-0055](../docs/adr/0055-ci-writes-a-durable-record.md)). So every round
 * writes the time of the last good sync into the store and the page works out its
 * age, which goes on growing when the loop is what has stopped.
 *
 * **Every round rebuilds the whole store.** It takes about a second, and nothing
 * has to be remembered about what was imported before: an edited marker or a
 * changed backfill simply shows its new form. The one thing a round refuses is a
 * branch whose history was replaced
 * ([ADR-0059](../docs/adr/0059-the-sync-refuses-a-rewritten-record.md)).
 *
 * **The command by hand sets the containers up or repairs them**, and asks the live
 * site which build it is serving (surface D). That question stays here because CI
 * and the container can't answer it: the expected build stamp is
 * `sha256(index.html + library.json)`, and `library.json` is built from the real
 * vault. D's rows live in `.trend/local/` on this machine only.
 *
 * ⚠️ **The sync container sees `.trend/` and nothing else of the computer**: no
 * checkout, no `.env`, no vault. It runs the code on `main` from a clone of its own,
 * so it holds no secret and needs none. **Nothing this file loads at run time may
 * come from `node_modules`**: that clone has no install. `gates/trend-layer.test.ts`
 * holds it.
 *
 * ⚠️ **`promtool` and Prometheus come from one pinned image.** One writes the blocks
 * and the other reads them, and two versions disagreeing surfaces as *the sync
 * worked and the dashboard is empty*
 * ([ADR-0058](../docs/adr/0058-the-trend-store-is-a-container.md)).
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from '../packages/cli/src/env.ts';
import { checkoutIsLinked } from './lib/ask-status.ts';
import { dockerOutput } from './lib/docker.ts';
import {
  coverPaths,
  describeStaleCover,
  probeBuild,
  probeCovers,
  stampOf,
  type CoverAnswer,
  type EdgeAnswer,
} from './lib/edge-probe.ts';
import { askTightenings, asksOf, localDay, readFloors, runRowsFrom } from './lib/floors.ts';
import { HISTORY_FILE, committedFrom } from './lib/duplication-history.ts';
import { gitOutput } from './lib/git.ts';
import {
  joinRecords,
  renderAsks,
  renderEdgeCheck,
  renderHistory,
  renderRenovations,
  renderSyncStatus,
} from './lib/metrics.ts';
import { parseRecord, runInfoOf, scoresOf } from './lib/metrics-read.ts';
import {
  STATE_FILE,
  SURVIVORS_REF,
  descends,
  fetchRecords,
  fetchSurvivors,
  holdsCommit,
  readRecord,
  recordsInOrder,
  trendDir,
  type FetchedRecord,
} from './lib/metrics-record.ts';
import { readDeclarations } from './lib/mutation-score.ts';
import { windowRecords, windowStamps } from './lib/ratchet-inputs.ts';
import { readRenovations } from './lib/renovations.ts';
import { REPO_ROOT } from './lib/repo-root.ts';
import { runExe } from './lib/run.ts';
import { parseRecord as parseNight, recordsNewestFirst } from './lib/survivor-record.ts';
import {
  MUTANT_NIGHTS,
  blocksToDelete,
  isBlockName,
  mutantsOfNight,
  parseState,
  rewrittenBranch,
  serializeState,
  stateAfter,
  withoutTips,
  type ScoredRun,
  type StoreState,
  type SyncProblem,
} from './lib/trend-state.ts';

const inContainer = process.argv.includes('--in-container');
const rebuild = process.argv.includes('--rebuild');

// Only the command by hand reads `.env`, for `SITE_URL`.
if (!inContainer) loadEnv();

/**
 * Settings for a trial beside the real thing, which must not touch it: other names
 * and ports, a scratch remote, a throwaway folder. Nobody sets these otherwise.
 */
const PREFIX = process.env['STACKS_TREND_NAME'] ?? 'stacks';
const PORT = process.env['STACKS_TREND_STORE_PORT'] ?? '9090';
const GRAFANA_PORT = process.env['STACKS_TREND_PAGE_PORT'] ?? '3000';
const REMOTE = process.env['STACKS_TREND_REMOTE'] ?? 'https://github.com/mephistopheles4/stacks';
const OWN_STORE = process.env['STACKS_TREND_DIR'];

function fail(message: string): never {
  console.error(`\nFAILED: ${message}`);
  process.exit(1);
}

/** `.trend/` of the main checkout, or `/trend` inside the container. Gitignored. */
const STORE = OWN_STORE ?? trendDir() ?? fail('git could not say where the main checkout is');
/** Rows only this machine has: surface D's, and `ask:status --record`'s. */
const LOCAL = join(STORE, 'local');
const STATE = join(STORE, STATE_FILE);

/** What the store says it holds, or `undefined` when the file is damaged. */
function readState(): StoreState | undefined {
  return existsSync(STATE) ? parseState(readFileSync(STATE, 'utf8')) : { blocks: [] };
}

/** Written whole and renamed into place, so a reader never meets half a file. */
function writeState(state: StoreState): void {
  const next = `${STATE}.next`;
  writeFileSync(next, serializeState(state), 'utf8');
  renameSync(next, STATE);
}

const now = (): number => Math.floor(Date.now() / 1000);

// ── One round, inside the container ─────────────────────────────────────────

/** The volume Prometheus reads, and the round's workbench beside it. */
const VOLUME = '/prometheus';
const TSDB = join(VOLUME, 'tsdb');
const NEXT = join(VOLUME, 'next');

/**
 * The tightening clause for the trend page (#463): the same asks the deploy print
 * makes, from `askTightenings`. It refuses, files and edits nothing (ADR-0111).
 *
 * ⚠️ **Judged on the records this round fetched, passed in.** `storedRecords()` reads
 * what the last round imported, and on a first round that is nothing, which would
 * draw as *nothing to tighten*.
 */
function asksDocument(fetched: FetchedRecord, at: number): string {
  const floors = readFloors();
  const stamps = windowStamps(floors, readRenovations());
  const today = localDay(new Date(at * 1000));
  const { asked } = askTightenings({
    rows: runRowsFrom(windowRecords(fetched, stamps)),
    floors,
    names: readDeclarations().scopes.map((scope) => scope.name),
    mutants: mutantsOfNight(newestNights(), scoredRuns(fetched)),
    stamps,
    today,
  });
  return renderAsks(asksOf(asked, today), at);
}

/** The headers of the newest `survivors` records. */
function newestNights(): { commit: string; runUrl: string; counts: StoredCounts }[] {
  const listing = gitOutput(['ls-tree', '-r', '--name-only', SURVIVORS_REF], REPO_ROOT) ?? '';
  return recordsNewestFirst(listing)
    .slice(0, MUTANT_NIGHTS)
    .map((path) => {
      const text = gitOutput(['cat-file', 'blob', `${SURVIVORS_REF}:${path}`], REPO_ROOT);
      if (text === undefined) throw new Error(`could not read ${path} on the survivors branch`);
      return parseNight(text).header;
    });
}

type StoredCounts = ReturnType<typeof parseNight>['header']['counts'];

/** The newest runs on `metrics` that scored, as far back as `newestNights` can need. */
function scoredRuns(fetched: FetchedRecord): ScoredRun[] {
  const runs: ScoredRun[] = [];
  for (const name of recordsInOrder(fetched.names).reverse()) {
    if (runs.length >= MUTANT_NIGHTS) break;
    const record = parseRecord(recordText(fetched, name));
    const info = runInfoOf(record);
    const scores = scoresOf(record);
    if (info === undefined || scores.size === 0) continue;
    runs.push({ commit: info['commit'] ?? '', runUrl: info['run_url'] ?? '', scores });
  }
  return runs;
}

function recordText(fetched: FetchedRecord, name: string): string {
  const text = readRecord(fetched.tip, name);
  if (text === undefined) throw new Error(`could not read the record ${name}`);
  return text;
}

/** The duplication backfill, from the committed `jscpd.history.json` (#454, ADR-0126). */
function historyDocument(): string {
  const path = join(REPO_ROOT, HISTORY_FILE);
  const committed = committedFrom(
    existsSync(path) ? readFileSync(path, 'utf8') : undefined,
    renderHistory,
  );
  if (committed.state === 'ok') return committed.rendered;
  throw new Error(
    `${HISTORY_FILE} is ${committed.state}${committed.state === 'malformed' ? `: ${committed.reason}` : ''}`,
  );
}

/**
 * Everything the page draws, as one document.
 *
 * ⚠️ **A part that can't be rendered fails the round.** The store is rebuilt whole, so
 * leaving a part out would take its line off the page with nothing said.
 */
function dataDocument(fetched: FetchedRecord, at: number): string {
  // Rows an older sync left behind: the backfill and the asks are rendered fresh now.
  const local = existsSync(LOCAL)
    ? readdirSync(LOCAL).filter((name) => !/-(history|ratchet)\.prom$/.test(name))
    : [];
  const onBranch = new Set(fetched.names);
  const records = recordsInOrder([...fetched.names, ...local]).map((name) =>
    onBranch.has(name) ? recordText(fetched, name) : readFileSync(join(LOCAL, name), 'utf8'),
  );
  return joinRecords([
    ...records,
    renderRenovations(readRenovations()),
    historyDocument(),
    asksDocument(fetched, at),
  ]);
}

/** Builds blocks from one document, in a folder of their own, and names them. */
function buildBlocks(folder: string, document: string): { folder: string; blocks: string[] } {
  mkdirSync(folder, { recursive: true });
  const source = `${folder}.prom`;
  writeFileSync(source, document, 'utf8');
  // Blocks of 30 days: the two-hour ones promtool writes by default are hundreds of
  // folders, and most of the time a rebuild takes.
  runExe(
    'promtool',
    [
      'tsdb',
      'create-blocks-from',
      'openmetrics',
      '--quiet',
      '--max-block-duration=720h',
      source,
      folder,
    ],
    REPO_ROOT,
  );
  const blocks = readdirSync(folder).filter(isBlockName);
  if (blocks.length === 0) throw new Error('promtool reported success and wrote no block');
  return { folder, blocks };
}

function moveIn(built: { folder: string; blocks: string[] }): void {
  for (const block of built.blocks) renameSync(join(built.folder, block), join(TSDB, block));
}

/**
 * Fetch, judge, import, swap.
 *
 * ⚠️ **The order of the last three steps is what makes a stop in the middle safe**: the
 * new blocks move in, `state.json` names them, and only then do the old ones go. The
 * store never holds less than it did, and the next round clears what is left over.
 */
function round(): number {
  const fetched = fetchRecords(REPO_ROOT, ['--no-filter']);
  const survivorsTip = fetchSurvivors();
  if (fetched === undefined || survivorsTip === undefined) {
    console.warn('! could not fetch the branches: nothing changed, and the age on the page grows');
    return 1;
  }

  const at = now();
  const state = readState();
  mkdirSync(TSDB, { recursive: true });
  rmSync(NEXT, { recursive: true, force: true });

  let problem: SyncProblem | undefined;
  let data: { folder: string; blocks: string[] } | undefined;
  if (state === undefined) {
    problem = 'failed';
    console.error(
      `! ${STATE_FILE} is damaged, so nobody can say whether a history was rewritten.\n` +
        '  Nothing was imported. `pnpm trend:sync --rebuild` accepts the branches as they stand.',
    );
  } else {
    problem = rewrittenBranch(
      state,
      { metrics: fetched.tip, survivors: survivorsTip },
      { holds: holdsCommit, descends },
    );
    if (problem !== undefined) console.error(`! nothing was imported: ${describe(problem)}`);
  }
  if (problem === undefined) {
    try {
      data = buildBlocks(join(NEXT, 'data'), dataDocument(fetched, at));
    } catch (error) {
      problem = 'failed';
      console.error('! the import failed, so the store keeps what it had:', error);
    }
  }

  const after =
    data === undefined
      ? stateAfter(state ?? { blocks: [] }, at, { kind: 'bad', problem: problem ?? 'failed' })
      : stateAfter(state ?? { blocks: [] }, at, {
          kind: 'good',
          tip: fetched.tip,
          survivorsTip,
          blocks: data.blocks,
        });
  // Blocks of its own, so a round that imports no data can still say so on the page.
  const status = buildBlocks(join(NEXT, 'status'), renderSyncStatus(after, at));

  const before = readdirSync(TSDB);
  if (data !== undefined) moveIn(data);
  moveIn(status);
  if (state === undefined) return 1; // Whose blocks are whose is not known, so none goes.
  writeState(after);
  for (const block of blocksToDelete(before, after.blocks)) {
    rmSync(join(TSDB, block), { recursive: true, force: true });
  }
  rmSync(NEXT, { recursive: true, force: true });
  if (data === undefined) return 1;
  console.log(
    `synced: ${String(fetched.names.length)} record(s) through ${fetched.tip.slice(0, 12)}`,
  );
  return 0;
}

function describe(problem: SyncProblem): string {
  if (problem === 'failed') {
    return 'the last sync failed, and the page still shows what the one before it imported.';
  }
  const branch = problem === 'metrics-rewritten' ? 'metrics' : 'survivors';
  return (
    `the \`${branch}\` branch was rewritten.\n` +
    '  The tip the last sync imported is no longer part of it. Append-only is a\n' +
    '  convention nothing enforces, so this is what noticing looks like. Find out what\n' +
    '  happened first; `pnpm trend:sync --rebuild` then accepts the branches as they stand.'
  );
}

// ── The containers ──────────────────────────────────────────────────────────

/** Pinned, and both halves come from it: the server, and the `promtool` in the sync's image. */
const IMAGE = 'prom/prometheus:v2.55.1';
const CONTAINER = `${PREFIX}-prometheus`;

/**
 * The page. Pinned for the store's reason: a dashboard that changes under you is not
 * a reading of anything.
 */
const GRAFANA_IMAGE = 'grafana/grafana:11.6.6';
const GRAFANA_CONTAINER = `${PREFIX}-grafana`;

const SYNC_CONTAINER = `${PREFIX}-sync`;

/** A network of their own, because Grafana reaches the store by container name. */
const NETWORK = `${PREFIX}-trend`;

/** The store and the sync's clone: `tsdb/` and `repo/`. Rebuildable from the branches. */
const VOLUME_NAME = `${PREFIX}-trend`;

/** Every published port binds here and nowhere else: the page has no login. */
const LOOPBACK = '127.0.0.1';

/** Docker takes a forward-slashed path on every platform; Windows does not give one. */
const mounted = STORE.replace(/\\/g, '/');

/**
 * One round as the loop runs it: a clone when there is none, then `main`'s newest
 * code. A round cut off in git leaves its lock file behind, which would stop every
 * later one, and nothing else ever uses this clone.
 */
const ROUND = [
  'set -e',
  `cd ${VOLUME}`,
  'if [ ! -d repo/.git ]; then',
  '  rm -rf repo clone',
  '  git clone -q --filter=blob:none --no-tags --single-branch --branch main "$REMOTE" clone',
  '  mv clone repo',
  'fi',
  'cd repo',
  "find .git -name '*.lock' -delete",
  'git remote set-url origin "$REMOTE"',
  'git fetch -q --no-tags origin +refs/heads/main:refs/remotes/origin/main',
  'git checkout -q -f --detach refs/remotes/origin/main',
  'node scripts/trend-sync.ts --in-container',
].join('\n');

/**
 * A round at once, then one every six hours: the nightly writes once a day. One that
 * fails is tried once more after ten minutes. One that hangs is ended.
 *
 * The wait asks the clock every minute. One long `sleep` stands still while the
 * computer sleeps, and the next round would come that much later.
 */
const LOOP = [
  'round() { timeout 600 sh -c "$0"; }',
  'while :; do',
  '  next=$(($(date +%s) + 21600))',
  '  if ! round; then',
  '    echo "this round did not sync: one more try in ten minutes"',
  '    sleep 600',
  '    round || echo "that one did not sync either: the next is at the usual time"',
  '  fi',
  '  while [ "$(date +%s)" -lt "$next" ]; do sleep 60; done',
  'done',
].join('\n');

/**
 * The sync's image: Node, git and the store's own `promtool`. The user is the one
 * the Prometheus image runs as, since the two share a volume.
 */
const SYNC_DOCKERFILE = [
  `FROM ${IMAGE} AS prometheus`,
  'FROM node:24-bookworm@sha256:94e2ee3f505eff24c7ce2b866a6df9285f9652c42c9beefd1070ec3effc13e1f',
  'COPY --from=prometheus /bin/promtool /bin/promtool',
  'USER 65534:65534',
  'ENV HOME=/tmp',
  `CMD ${JSON.stringify(['sh', '-c', LOOP, ROUND])}`,
  '',
].join('\n');

/** Named after its content, so a changed loop is a changed image and the container is replaced. */
const SYNC_IMAGE = `stacks-sync:${createHash('sha256').update(SYNC_DOCKERFILE).digest('hex').slice(0, 12)}`;

const STORE_ARGS = [
  // Nothing to scrape: every sample arrives as a block the sync built.
  '--config.file=/dev/null',
  `--storage.tsdb.path=${TSDB.replace(/\\/g, '/')}`,
  // Ten years. The default is 15 days, which would delete the history hours later.
  '--storage.tsdb.retention.time=10y',
  // Prometheus must never merge blocks here: a merged one has a new name, and a round
  // whose import fails keeps the old blocks by name. The two durations stop it merging
  // neighbours, and the last flag stops it merging blocks that share a moment, which the
  // data and the status always do.
  '--storage.tsdb.min-block-duration=2h',
  '--storage.tsdb.max-block-duration=2h',
  '--no-storage.tsdb.allow-overlapping-compaction',
];

/**
 * Grafana, provisioned from the sync's clone, with nothing leaving the machine.
 *
 * A stock Grafana reports usage, checks for updates, reads a news feed and downloads
 * plugins when it starts. The page carries the owner's reading, so all of it is off.
 * Anonymous access with no login is the other half: a localhost page over provisioned
 * files has nothing a password would protect.
 */
const GRAFANA_ENV = [
  'GF_ANALYTICS_ENABLED=false',
  'GF_ANALYTICS_REPORTING_ENABLED=false',
  'GF_ANALYTICS_CHECK_FOR_UPDATES=false',
  'GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES=false',
  'GF_ANALYTICS_FEEDBACK_LINKS_ENABLED=false',
  'GF_NEWS_NEWS_FEED_ENABLED=false',
  'GF_PLUGINS_PREINSTALL_DISABLED=true',
  'GF_PLUGINS_PUBLIC_KEY_RETRIEVAL_DISABLED=true',
  'GF_SECURITY_DISABLE_GRAVATAR=true',
  // One daily request to grafana.com has no switch of its own, so its address goes nowhere.
  'GF_GRAFANA_COM_URL=http://127.0.0.1:9',
  'GF_GRAFANA_COM_API_URL=http://127.0.0.1:9/api',
  'GF_AUTH_ANONYMOUS_ENABLED=true',
  'GF_AUTH_ANONYMOUS_ORG_ROLE=Admin',
  'GF_AUTH_DISABLE_LOGIN_FORM=true',
  'GF_AUTH_BASIC_ENABLED=false',
  'GF_USERS_ALLOW_SIGN_UP=false',
  'GF_PATHS_PROVISIONING=/stacks/repo/grafana/provisioning',
];

/** One container, as it is created and as an existing one is compared with. */
interface Wanted {
  name: string;
  image: string;
  /** Destination to a volume's name or a folder. */
  mounts: Readonly<Record<string, { source: string; readOnly?: boolean }>>;
  /** `3000/tcp` to the one binding wanted. */
  ports: Readonly<Record<string, string>>;
  env: readonly string[];
  args: readonly string[];
  /** What the others call it on the network, when that is not its own name. */
  alias?: string;
}

const PROMETHEUS: Wanted = {
  name: CONTAINER,
  image: IMAGE,
  mounts: { [VOLUME]: { source: VOLUME_NAME } },
  ports: { '9090/tcp': `${LOOPBACK}:${PORT}` },
  env: [],
  args: STORE_ARGS,
  // The datasource file names it, whatever a trial calls the container.
  alias: 'stacks-prometheus',
};

const SYNC: Wanted = {
  name: SYNC_CONTAINER,
  image: SYNC_IMAGE,
  mounts: { [VOLUME]: { source: VOLUME_NAME }, '/trend': { source: mounted } },
  ports: {},
  env: [`REMOTE=${REMOTE}`, 'STACKS_TREND_DIR=/trend'],
  args: [],
};

const GRAFANA: Wanted = {
  name: GRAFANA_CONTAINER,
  image: GRAFANA_IMAGE,
  mounts: { '/stacks': { source: VOLUME_NAME, readOnly: true } },
  ports: { '3000/tcp': `${LOOPBACK}:${GRAFANA_PORT}` },
  env: GRAFANA_ENV,
  args: [],
};

function docker(args: readonly string[]): string | undefined {
  return dockerOutput(args, REPO_ROOT);
}

/** `running`, `exited`, or `undefined` when there is no such container. */
function containerStateOf(name: string): string | undefined {
  const found = docker(['ps', '-a', '--filter', `name=^${name}$`, '--format', '{{.State}}']);
  return found === undefined || found === '' ? undefined : found;
}

function requireDocker(): void {
  if (docker(['version', '--format', '{{.Server.Version}}']) !== undefined) return;
  fail(
    'Docker is not answering, and the trend page is three containers.\n' +
      '  Start Docker Desktop and run this again. See docs/commands.md.',
  );
}

function ensureNetwork(): void {
  if (docker(['network', 'inspect', '--format', '{{.Name}}', NETWORK]) === NETWORK) return;
  runExe('docker', ['network', 'create', NETWORK], REPO_ROOT);
}

/** `docker inspect`'s fields that `docker start` would silently keep. */
interface Inspected {
  Config: { Image: string; Env: string[] | null; Cmd: string[] | null };
  HostConfig: {
    PortBindings: Record<string, { HostIp: string; HostPort: string }[] | null> | null;
    RestartPolicy: { Name: string };
  };
  Mounts: { Type: string; Name?: string; Source: string; Destination: string; RW: boolean }[];
}

/**
 * Why a container that is already there can't be reused, or `undefined` when it can.
 *
 * ⚠️ **A container keeps everything it was created with**, and `docker start` applies
 * nothing new. So one made by an older version of this file, or by another checkout,
 * can look right and serve another folder, publish the page to the network or go on
 * phoning home. Every property this file sets is compared, extra mounts included.
 */
function refuseReuse(want: Wanted): string | undefined {
  const text = docker(['container', 'inspect', '--format', '{{json .}}', want.name]);
  if (text === undefined) return 'docker could not describe it';
  const { Config, HostConfig, Mounts } = JSON.parse(text) as Inspected;

  if (Config.Image !== want.image) return `it runs ${Config.Image}, want ${want.image}`;

  const found = new Map(Mounts.map((mount) => [mount.Destination, mount]));
  for (const [destination, { source, readOnly }] of Object.entries(want.mounts)) {
    const at = found.get(destination);
    const from = at?.Type === 'volume' ? at.Name : at?.Source;
    if (from !== source) return `it has ${from ?? 'nothing'} at ${destination}, want ${source}`;
    if (at?.RW === (readOnly === true)) return `${destination} is mounted with the wrong access`;
    found.delete(destination);
  }
  const extra = [...found.keys()];
  if (extra.length > 0) return `it also mounts ${extra.join(', ')}`;

  const published = HostConfig.PortBindings ?? {};
  const ports = Object.entries(published).flatMap(([port, bindings]) =>
    (bindings ?? []).map((one) => `${port} on ${one.HostIp}:${one.HostPort}`),
  );
  const wantedPorts = Object.entries(want.ports).map(([port, at]) => `${port} on ${at}`);
  if (ports.join() !== wantedPorts.join()) {
    return `it publishes ${ports.join(', ') || 'nothing'}, want ${wantedPorts.join(', ') || 'nothing'}`;
  }

  if (!want.env.every((pair) => (Config.Env ?? []).includes(pair))) {
    return 'it was created with other settings';
  }
  if (want.args.length > 0 && (Config.Cmd ?? []).join('\n') !== want.args.join('\n')) {
    return 'it was created with other arguments';
  }
  if (HostConfig.RestartPolicy.Name !== 'unless-stopped') return 'it does not start with Docker';
  return undefined;
}

/** Brings one container up, creating or replacing it when needed. */
function start(want: Wanted): void {
  if (containerStateOf(want.name) !== undefined) {
    const refusal = refuseReuse(want);
    if (refusal === undefined) {
      runExe('docker', ['start', want.name], REPO_ROOT);
      return;
    }
    console.log(`recreating ${want.name}: ${refusal}`);
    runExe('docker', ['rm', '-f', want.name], REPO_ROOT);
  }
  runExe(
    'docker',
    [
      'run',
      '-d',
      '--init',
      '--restart',
      'unless-stopped',
      '--name',
      want.name,
      '--network',
      NETWORK,
      ...(want.alias === undefined ? [] : ['--network-alias', want.alias]),
      ...Object.entries(want.ports).flatMap(([port, at]) => ['-p', `${at}:${port}`]),
      ...Object.entries(want.mounts).flatMap(([at, { source, readOnly }]) => [
        '-v',
        `${source}:${at}${readOnly === true ? ':ro' : ''}`,
      ]),
      ...want.env.flatMap((pair) => ['-e', pair]),
      want.image,
      ...want.args,
    ],
    REPO_ROOT,
  );
}

/** Builds the sync's image unless this exact one is there. No context, so no file is sent. */
function buildSyncImage(): void {
  if (docker(['image', 'inspect', '--format', '{{.Id}}', SYNC_IMAGE]) !== undefined) return;
  console.log(`building ${SYNC_IMAGE}`);
  const built = spawnSync('docker', ['build', '--quiet', '--tag', SYNC_IMAGE, '-'], {
    input: SYNC_DOCKERFILE,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (built.status !== 0) fail('the sync image could not be built');
}

/** Where to look, printed the same way whichever path got here. */
function sayWhereToLook(): void {
  console.log(
    `dashboard: http://localhost:${GRAFANA_PORT}/d/stacks-trend-layer\n` +
      `store:     http://localhost:${PORT}`,
  );
}

// ── Surface D ───────────────────────────────────────────────────────────────

/**
 * D's probe, and it is deliberately shorter than a deploy's.
 *
 * `deploy:site` waits out edge propagation because an upload just happened.
 * Nothing just happened here, so there is nothing to catch up with — the
 * retries exist only so a **single** refusal is never reported as a standing
 * one, which is a different question and needs far less time.
 */
const PROBE = { attempts: 3, waitMs: 5_000 };

const DIST = join(REPO_ROOT, 'packages', 'site', 'dist');

interface ShippedBook {
  readonly cover?: string;
  readonly heldCover?: string;
}

/** Each cover's bytes in the build that was last published. */
function builtCovers(): Map<string, Uint8Array> {
  const covers = new Map<string, Uint8Array>();
  const library = join(DIST, 'library.json');
  if (!existsSync(library)) return covers;

  // `books` is optional here and not in the builder's own shape: a `dist/` can
  // be anything on disk, and a missing key would throw out of surface D and
  // take the whole command down with it.
  const parsed = JSON.parse(readFileSync(library, 'utf8')) as { books?: ShippedBook[] };
  for (const cover of coverPaths(parsed.books ?? [])) {
    const path = join(DIST, cover);
    if (existsSync(path)) covers.set(cover, readFileSync(path));
  }
  return covers;
}

function sayBuild(origin: string, expected: string, answer: EdgeAnswer): void {
  if (answer.kind === 'current') {
    console.log(`  ${origin} is serving build ${expected}`);
    return;
  }
  if (answer.kind === 'stale') {
    console.warn(
      `! ${origin} is serving ${answer.serving === undefined ? 'a build with no stamp' : `build ${answer.serving}`}, not ${expected}\n` +
        '  A real answer, and a red one: the site changed under the last deploy, or a\n' +
        '  cache is holding the previous index.html. `pnpm deploy:site --check-only`\n' +
        '  asks again without rebuilding anything.',
    );
    return;
  }
  if (answer.kind === 'refused') {
    console.warn(
      `! ${origin} refused this check — HTTP ${String(answer.status)}, after ${String(PROBE.attempts)} attempts\n` +
        '  Refused, not stale: nothing was read, so nothing is claimed about what the\n' +
        '  site is serving. The row records run_ok 0 and no build number.\n' +
        '  Bot protection is the usual cause; name it at dash.cloudflare.com → your\n' +
        '  zone → Security → Events. Sending a browser user agent does NOT fix this\n' +
        '  and has been measured. See ADR-0027.',
    );
    return;
  }
  // The row is still written: *nothing answered* is a fact about the origin,
  // and D's series going quiet is the one thing per-series staleness could not
  // then tell apart from D never having run.
  console.warn(`! could not reach ${origin} at all — recording run_ok 0 and no build number`);
}

function sayCovers(answer: CoverAnswer): void {
  if (answer.kind === 'unreachable' || answer.kind === 'refused') return;
  if (answer.checked === 0) return;

  // Said whether or not anything was stale, because "0 stale of 41" while six
  // were never compared is a green that means nothing.
  if (answer.uncomparable.length > 0) {
    console.warn(
      `! ${String(answer.uncomparable.length)} cover(s) came back as something other than an image, so they were not compared:\n` +
        answer.uncomparable
          .slice(0, 5)
          .map((cover) => `    ${cover}`)
          .join('\n') +
        '\n  Not stale and not clean — unmeasured. The site answers a path it does not\n' +
        '  have with its own page, which is the usual cause.',
    );
  }

  if (answer.stale.length === 0) {
    const compared = answer.checked - answer.uncomparable.length;
    console.log(`  ${String(compared)} of ${String(answer.checked)} cover(s) match this build`);
    return;
  }
  console.warn(
    `! ${String(answer.stale.length)} of ${String(answer.checked)} cover(s) are not the ones this build holds:\n` +
      answer.stale
        .slice(0, 5)
        .map((one) => `    ${describeStaleCover(one)}`)
        .join('\n'),
  );
}

/**
 * Probe the origin and write D's row, or say why there was nothing to ask.
 *
 * A skip is a gap in D's series and that is the honest shape: D is reported and
 * never refused, and a row invented from an unstamped `dist/` would be a
 * measurement of nothing.
 */
async function probeOrigin(): Promise<void> {
  const origin = process.env['SITE_URL']?.replace(/\/$/, '');
  if (origin === undefined || origin === '') {
    console.log('surface D: skipped — SITE_URL is not set (see .env.example)');
    return undefined;
  }

  const index = join(DIST, 'index.html');
  const expected = existsSync(index) ? stampOf(readFileSync(index, 'utf8')) : undefined;
  if (expected === undefined) {
    console.log(
      `surface D: skipped — ${existsSync(index) ? 'dist/index.html carries no build stamp' : 'there is no local dist/'}.\n` +
        '  D asks whether the origin is serving what you last published, so it needs\n' +
        '  that build on this machine. Run `pnpm deploy:site` and it will have one.',
    );
    return undefined;
  }

  console.log(`surface D: asking ${origin} which build it is serving`);
  const build = await probeBuild(origin, expected, {
    ...PROBE,
    onRetry: (message, attempt, attempts) =>
      console.log(`  retrying (${String(attempt)}/${String(attempts - 1)}) — ${message}`),
  });
  sayBuild(origin, expected, build);

  // Only when the origin answered at all. Asking thirty times more of a zone
  // that refused the first request tells nobody anything.
  const covers =
    build.kind === 'refused' || build.kind === 'unreachable'
      ? undefined
      : await probeCovers(origin, builtCovers());
  if (covers !== undefined) sayCovers(covers);

  const timestamp = Math.floor(Date.now() / 1000);
  const name = `${String(timestamp)}-edge.prom`;
  writeFileSync(
    join(LOCAL, name),
    renderEdgeCheck({
      timestamp,
      origin,
      expected,
      build,
      covers:
        covers === undefined || covers.kind !== 'checked'
          ? undefined
          : {
              checked: covers.checked,
              stale: covers.stale.length,
              uncomparable: covers.uncomparable.length,
            },
    }),
    'utf8',
  );
}

// ── The command by hand ─────────────────────────────────────────────────────

/** How long the command waits for the round it asked for. A first one also clones. */
const ROUND_WAIT_MS = 120_000;

/** The state once a round has ended after `previous`, or `undefined` when none did in time. */
async function nextRound(previous: number | undefined): Promise<StoreState | undefined> {
  const deadline = Date.now() + ROUND_WAIT_MS;
  while (Date.now() < deadline) {
    const state = readState();
    if (state?.attemptedAt !== undefined && state.attemptedAt !== previous) return state;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return undefined;
}

/**
 * The store before the sync moved into its own volume. Everything in it came from the
 * branches and from `.trend/local/`, so once a round has imported those it is a copy.
 */
function removeOldStore(): void {
  for (const name of ['tsdb', 'incoming.prom', 'prometheus.yml']) {
    rmSync(join(STORE, name), { recursive: true, force: true });
  }
}

async function main(): Promise<number> {
  if (OWN_STORE === undefined) {
    const linked = checkoutIsLinked(
      (flag) => gitOutput(['rev-parse', '--path-format=absolute', flag], REPO_ROOT) ?? '',
    );
    if (linked === undefined) fail('git could not say which checkout this is');
    if (linked) {
      fail(
        'this is a linked worktree, and the trend page belongs to the main checkout.\n' +
          `  Run it there: ${join(STORE, '..')}`,
      );
    }
  }
  if (!rebuild && readState() === undefined) {
    fail(
      `${STATE} is damaged, so nobody can say whether a history was rewritten.\n` +
        '  `pnpm trend:sync --rebuild` accepts the branches as they stand and starts again.',
    );
  }
  requireDocker();
  mkdirSync(LOCAL, { recursive: true });

  await probeOrigin();

  ensureNetwork();
  buildSyncImage();
  // First, so the volume belongs to the user both containers run as.
  start(PROMETHEUS);

  // Stopped before anything is read, so a round under way can't write in between.
  if (containerStateOf(SYNC_CONTAINER) !== undefined) {
    runExe('docker', ['stop', SYNC_CONTAINER], REPO_ROOT);
  }
  const state = readState();
  if (rebuild) writeState(withoutTips(state ?? { blocks: [] }));
  start(SYNC);
  const after = await nextRound(state?.attemptedAt);
  start(GRAFANA);
  sayWhereToLook();

  if (after === undefined) {
    console.error(
      '\n! no round ended within two minutes. The sync tries again by itself, and\n' +
        `  the page shows when it last worked. \`docker logs ${SYNC_CONTAINER}\` says why;\n` +
        '  no internet is the usual cause.',
    );
    return 1;
  }
  if (after.problem !== undefined) {
    console.error(`\n! ${describe(after.problem)}`);
    if (after.problem === 'failed') console.error(`  \`docker logs ${SYNC_CONTAINER}\` says why.`);
    return 1;
  }
  removeOldStore();
  console.log(
    '\nsynced. The page shows it within a minute, and from now on it syncs every six hours.',
  );
  return 0;
}

process.exitCode = inContainer ? round() : await main();
