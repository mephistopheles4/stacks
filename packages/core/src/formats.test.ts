import { expect, it } from 'vitest';
import { readFormats } from './formats.ts';

it('reads a format the owner wrote with spaces or capitals', () => {
  expect(readFormats([' Kindle ', 'audiobook', 'scroll'])).toEqual(['kindle', 'audiobook']);
});
