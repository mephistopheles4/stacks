/**
 * sharp, with libvips's open-file cache turned off.
 *
 * libvips keeps a file it opened by path open in its operation cache. On Windows an
 * open file can be neither overwritten nor deleted, so a cover read by path, and then
 * rewritten or removed in the same process, fails with EBUSY or UNKNOWN. That broke 11
 * of the publish and G20 tests on a Windows host, and with them `pnpm deploy:site`,
 * which runs those tests before it publishes. Linux allows both, so CI never saw it.
 *
 * Only the file cache is turned off. The memory cache for decoded images stays as
 * sharp ships it. The setting is process-wide, so every module that opens an image by
 * path imports sharp from here, which makes the setting run before its first read.
 */
import sharp from 'sharp';

sharp.cache({ files: 0 });

export default sharp;
export type { Metadata, Sharp } from 'sharp';
