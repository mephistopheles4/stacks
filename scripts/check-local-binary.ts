/**
 * Downloads BrowserStack's Local binary for this system, checks who signed for it and says what it
 * found: on Windows the program's own code signature (ADR-0283), elsewhere the Linux build against
 * BrowserStack's signed checksum list (ADR-0243). **It never runs the binary and needs no key.** `devices.yml` runs it before
 * the step that holds the key, and `local-binary.yml` on a pull request that touches the check.
 *
 *     node scripts/check-local-binary.ts [--out <path>]
 *
 *     --out <path>   keep the checked binary there; without it nothing is kept
 */
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadBinary, downloadWindowsBinary } from './lib/local-binary.ts';

const [flag, out, ...rest] = process.argv.slice(2);
if (flag !== undefined && (flag !== '--out' || out === undefined || rest.length > 0)) {
  console.error('check-local-binary: the one argument is --out <path>');
  process.exit(1);
}
const scratch = mkdtempSync(join(tmpdir(), 'local-binary-'));
try {
  const download = process.platform === 'win32' ? downloadWindowsBinary : downloadBinary;
  const { path, line } = await download(scratch, (url, init) => fetch(url, init));
  if (out !== undefined) copyFileSync(path, out);
  console.log(line);
} catch (error) {
  console.error(
    `check-local-binary: ${error instanceof Error ? error.message : 'unknown failure'}`,
  );
  process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
