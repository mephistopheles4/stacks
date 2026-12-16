import { describe, expect, it } from 'vitest';
import sharp from './sharp.ts';

describe('sharp, as core imports it', () => {
  it('keeps no file open once a read by path is done', () => {
    // A file libvips keeps open can be neither rewritten nor deleted on Windows (EBUSY),
    // which broke 11 publish and G20 tests there. Linux allows both, so CI sees only
    // this setting, and those tests show the effect on a Windows host.
    expect(sharp.cache().files.max).toBe(0);
  });
});
