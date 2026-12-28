/**
 * Downloads BrowserStack's Local binary for this system, checks who signed for it and says what it
 * found: on Windows the program's own code signature (ADR-0283), elsewhere the Linux build against
 * BrowserStack's signed checksum list (ADR-0243). **It never runs the binary and needs no key.** `devices.yml` runs it before
 * the step that holds the key, and `local-binary.yml` on a pull request that touches the check.
 *
 *     node scripts/check-local-binary.ts [--shared | --out <path>]
 *
 *     --shared       keep the checked binary in the main checkout, where the bridge looks for it
 *     --out <path>   keep it there instead; with neither, nothing is kept
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mainCheckout } from '../packages/cli/src/env.ts';
import { downloadBinary, downloadWindowsBinary } from './lib/local-binary.ts';
import { binaryDestination, keepBinary } from './lib/shared-binary.ts';

const destination = binaryDestination(process.argv.slice(2), mainCheckout());
if (typeof destination === 'string') {
  console.error(`check-local-binary: ${destination}`);
  process.exit(1);
}
const scratch = mkdtempSync(join(tmpdir(), 'local-binary-'));
try {
  const download = process.platform === 'win32' ? downloadWindowsBinary : downloadBinary;
  const { path, line } = await download(scratch, (url, init) => fetch(url, init));
  if (destination.path !== undefined) keepBinary(path, destination.path);
  console.log(line);
  if (destination.path !== undefined) console.log(`kept at ${destination.path}`);
} catch (error) {
  console.error(
    `check-local-binary: ${error instanceof Error ? error.message : 'unknown failure'}`,
  );
  process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
