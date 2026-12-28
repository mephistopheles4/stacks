/**
 * Fetches BrowserStack's Local binary and checks who signed for it (ADR-0243).
 *
 * `devices.yml` runs this in a step of its own, **before the step that holds the BrowserStack key**,
 * so `gpgv` never reads a downloaded file beside the key. `scripts/lib/key-job.test.ts` holds the
 * order's other half: the key step's import graph does not reach this module.
 *
 * That signed list names Linux builds only. The Windows build carries a code signature instead,
 * and `downloadWindowsBinary` has Windows check it (ADR-0283).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './repo-root.ts';

/**
 * The binary the device check's CI job runs, and who must have signed for it (ADR-0243).
 * BrowserStack serves only its latest Linux build, with no version in the address, and publishes a
 * SHA-256 list beside it signed with its own GPG key. What is pinned here is **that key**: a build
 * runs only when its hash is in a list the key signed. The binary reads the account's access key,
 * so an unsigned one would run beside it.
 *
 * The key is `browserstack-signing-key.asc` in this folder, as keys.openpgp.org serves it. Its
 * fingerprint is stated here too, and both must agree. ⚠️ The copy is fixed: a key BrowserStack
 * replaces is noticed when its lists stop verifying, and one it revokes is not noticed at all.
 */
export const LOCAL_BINARY = {
  base: 'https://local-downloads.browserstack.com/binaries/release/latest_unzip/',
  name: 'BrowserStackLocal-linux-x64',
  sums: 'BrowserStackLocal-unzipped-SHA256SUMS',
  signature: 'BrowserStackLocal-unzipped-SHA256SUMS.asc',
} as const;

/** A signing key: its armored text, and the fingerprint it must have. */
export interface SigningKey {
  readonly armored: string;
  readonly fingerprint: string;
}

/** BrowserStack's key, from the file beside this module. */
export function browserstackSigningKey(): SigningKey {
  return {
    armored: readFileSync(
      join(REPO_ROOT, 'scripts', 'lib', 'browserstack-signing-key.asc'),
      'utf8',
    ),
    fingerprint: '2F33AD14CAECB66DC20CF5F40B2DE38DBDE36F90',
  };
}

/** The bytes inside an ASCII-armored block. `gpgv` reads a binary keyring only. */
export function dearmor(armored: string): Buffer {
  const body =
    /-----BEGIN [^\n]+-----\n(?:[^\n]+\n)*\n([A-Za-z0-9+/=\n]+?)\n(?:=[^\n]{4}\n)?-----END /.exec(
      armored.replaceAll('\r\n', '\n'),
    )?.[1];
  if (body === undefined) throw new Error('the signing key file holds no armored key');
  return Buffer.from(body, 'base64');
}

/**
 * Checks `signature` over `sums` with `gpgv`, in `dir`, and returns the day it was signed. Throws on
 * anything but a good signature by `key`. ⚠️ **The verdict is read from the status lines, never the
 * exit code alone**: `gpgv` exits 0 for a signature by a key that has since expired. Nothing it
 * prints is repeated.
 */
function signedOn(dir: string, sums: Uint8Array, signature: Uint8Array, key: SigningKey): string {
  writeFileSync(join(dir, 'key.gpg'), dearmor(key.armored));
  writeFileSync(join(dir, 'sums'), sums);
  writeFileSync(join(dir, 'sums.asc'), signature);
  const run = spawnSync(
    'gpgv',
    ['--homedir', '.', '--status-fd', '1', '--keyring', './key.gpg', 'sums.asc', 'sums'],
    { cwd: dir, encoding: 'utf8', timeout: 30_000 },
  );
  if (run.error !== undefined) {
    throw new Error('gpgv could not be run, so the Local binary is unchecked; it is not run');
  }
  const status = (word: string): readonly string[] | undefined =>
    run.stdout
      .split(/\r?\n/)
      .map((line) => line.split(' '))
      .find((words) => words[0] === '[GNUPG:]' && words[1] === word);
  const refuse = (why: string): Error =>
    new Error(`the Local binary's checksum list ${why}; the binary is refused and not run`);
  if (status('EXPKEYSIG') !== undefined) throw refuse('is signed by a key that has expired');
  if (status('EXPSIG') !== undefined) throw refuse('has a signature that has expired');
  if (status('NO_PUBKEY') !== undefined)
    throw refuse('is signed by a key that is not the pinned one');
  const valid = status('VALIDSIG');
  if (run.status !== 0 || status('GOODSIG') === undefined || valid?.at(-1) !== key.fingerprint) {
    throw refuse('has no valid signature by the pinned key');
  }
  return valid[3] ?? 'an unknown day';
}

/** The hash a checksum list gives for `name`, when it names it exactly once. */
function listedHash(sums: Uint8Array, name: string): string | undefined {
  const found = Buffer.from(sums)
    .toString('utf8')
    .split(/\r?\n/)
    .map((line) => /^([0-9a-f]{64}) [ *](.+)$/.exec(line))
    .filter((match) => match?.[2] === name);
  return found.length === 1 ? found[0]?.[1] : undefined;
}

export interface VerifiedBinary {
  readonly path: string;
  /** One line for the job log: which build ran, and when BrowserStack signed for it. */
  readonly line: string;
}

/**
 * Downloads the binary, its checksum list and the list's signature, and writes the binary into
 * `dir` **only when the list is signed by `key` and gives the binary's own hash**. A refusal's
 * message carries no bytes and no hash read. A redirect is an error, so the host stays the pinned
 * one whatever the answer says.
 */
export async function downloadBinary(
  dir: string,
  get: (url: string, init: RequestInit) => Promise<Response>,
  key: SigningKey = browserstackSigningKey(),
): Promise<VerifiedBinary> {
  const fetched = async (name: string): Promise<Uint8Array> => {
    const reply = await get(LOCAL_BINARY.base + name, { redirect: 'error' });
    if (!reply.ok) throw new Error(`${name} answered HTTP ${String(reply.status)}; nothing is run`);
    return new Uint8Array(await reply.arrayBuffer());
  };
  const sums = await fetched(LOCAL_BINARY.sums);
  const day = signedOn(dir, sums, await fetched(LOCAL_BINARY.signature), key);
  const listed = listedHash(sums, LOCAL_BINARY.name);
  if (listed === undefined) {
    throw new Error(
      'the signed checksum list does not name the Local binary exactly once; it is not run',
    );
  }
  const bytes = await fetched(LOCAL_BINARY.name);
  if (createHash('sha256').update(bytes).digest('hex') !== listed) {
    throw new Error(
      'the Local binary is not the one BrowserStack signed for; it is refused and not run',
    );
  }
  const path = join(dir, 'BrowserStackLocal');
  writeFileSync(path, bytes, { mode: 0o700 });
  return {
    path,
    line: `the Local binary is the one BrowserStack signed for on ${day}, SHA-256 ${listed}`,
  };
}

/** BrowserStack's Windows build, beside the Linux one, and the company its certificate must name. */
export const WINDOWS_BINARY = {
  url: `${LOCAL_BINARY.base}BrowserStackLocal.exe`,
  organisation: 'BrowserStack, Inc.',
  country: 'US',
} as const;

/** What Windows says of a file's signature. */
export interface WindowsSignature {
  /** `Valid` only when the file is unchanged since signing and the chain ends at a trusted root. */
  readonly status: string;
  /** `Authenticode` for a signature in the file itself. */
  readonly kind: string;
  /** The signer's distinguished name, as .NET writes it: a value with a comma is quoted. */
  readonly subject: string;
}

/** Every value of `field` in a distinguished name; none when any part of the name does not parse. */
function nameValues(subject: string, field: string): string[] {
  const part = /([A-Za-z0-9.]+)=("(?:[^"]|"")*"|[^",]*)(?:, |$)/y;
  const values: string[] = [];
  while (part.lastIndex < subject.length) {
    const match = part.exec(subject);
    if (match === null) return [];
    if (match[1] === field) values.push((match[2] ?? '').replace(/^"(.*)"$/, '$1'));
  }
  return values;
}

/**
 * Asks Windows about `path`'s signature, or `undefined` when it gave no readable answer. The path
 * travels in the environment, so nothing in it is read as script. `PSModulePath` is dropped because
 * the one PowerShell 7 sets stops Windows PowerShell from loading the module this needs.
 */
export function askWindows(path: string): WindowsSignature | undefined {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(PSModulePath$|BROWSERSTACK_)/i.test(name)),
  );
  const run = spawnSync(
    join(
      process.env['SystemRoot'] ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    ),
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$s = Get-AuthenticodeSignature -LiteralPath $env:CHECKED_FILE; ' +
        '@{ status = "$($s.Status)"; kind = "$($s.SignatureType)"; ' +
        'subject = "$($s.SignerCertificate.Subject)" } | ConvertTo-Json -Compress',
    ],
    { env: { ...env, CHECKED_FILE: path }, encoding: 'utf8', timeout: 60_000 },
  );
  if (run.error !== undefined || run.status !== 0) return undefined;
  try {
    const { status, kind, subject } = JSON.parse(run.stdout) as Record<string, unknown>;
    if (typeof status !== 'string' || typeof kind !== 'string' || typeof subject !== 'string') {
      return undefined;
    }
    return { status, kind, subject };
  } catch {
    return undefined;
  }
}

/**
 * Downloads the Windows program and keeps it in `dir` **only when Windows calls its signature valid
 * and the signer is BrowserStack**. Until then it has a name Windows does not run.
 */
export async function downloadWindowsBinary(
  dir: string,
  get: (url: string, init: RequestInit) => Promise<Response>,
  ask: (path: string) => WindowsSignature | undefined = askWindows,
): Promise<VerifiedBinary> {
  const reply = await get(WINDOWS_BINARY.url, { redirect: 'error' });
  if (!reply.ok) {
    throw new Error(`the Local program answered HTTP ${String(reply.status)}; it is not run`);
  }
  const bytes = new Uint8Array(await reply.arrayBuffer());
  const unchecked = join(dir, 'unchecked.download');
  try {
    writeFileSync(unchecked, bytes);
    const signature = ask(unchecked);
    if (signature?.status !== 'Valid' || signature.kind !== 'Authenticode') {
      throw new Error('Windows finds no valid signature in the Local program; it is not run');
    }
    const only = (field: string, wanted: string): boolean => {
      const values = nameValues(signature.subject, field);
      return values.length === 1 && values[0] === wanted;
    };
    if (!only('O', WINDOWS_BINARY.organisation) || !only('C', WINDOWS_BINARY.country)) {
      throw new Error('the Local program is not signed by BrowserStack; it is not run');
    }
    const path = join(dir, 'BrowserStackLocal.exe');
    renameSync(unchecked, path);
    const hash = createHash('sha256').update(bytes).digest('hex');
    return {
      path,
      line: `the Local program is signed by ${WINDOWS_BINARY.organisation}, which Windows calls valid, SHA-256 ${hash}`,
    };
  } finally {
    rmSync(unchecked, { force: true });
  }
}
