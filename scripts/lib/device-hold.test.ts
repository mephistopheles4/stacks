/** How long each device holds the book in the three-device check (STACKS-38). */
import { expect, it } from 'vitest';
import { DEVICES } from './device-check.ts';

it('holds the book for 60 seconds on the Pixel and 10 on the iPhone and the desktop', () => {
  expect(Object.fromEntries(DEVICES.map((device) => [device.slug, device.holdMs]))).toEqual({
    pixel: 60_000,
    iphone: 10_000,
    desktop: 10_000,
  });
});
