/**
 * Downloads BrowserStack's Local binary, checks it against BrowserStack's signed checksum list, says
 * what it found and deletes it. **It never runs the binary and needs no key**, so a pull request can
 * show that a change to the check still accepts the real file (`.github/workflows/local-binary.yml`).
 *
 *     node scripts/check-local-binary.ts
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadBinary } from './lib/browserstack-local.ts';

const scratch = mkdtempSync(join(tmpdir(), 'local-binary-'));
try {
  const { line } = await downloadBinary(scratch, (url, init) => fetch(url, init));
  console.log(line);
} catch (error) {
  console.error(
    `check-local-binary: ${error instanceof Error ? error.message : 'unknown failure'}`,
  );
  process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
