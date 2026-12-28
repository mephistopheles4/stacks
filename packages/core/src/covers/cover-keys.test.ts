import { describe, expect, it } from 'vitest';
import { coverKeys } from './cover-keys.ts';

describe('coverKeys', () => {
  it('gives a note its cover, where the picture came from, and its colour', () => {
    expect(
      coverKeys({ relativePath: 'covers/salt.jpg', source: 'open-library', spineColor: '#205080' }),
    ).toEqual({ cover: 'covers/salt.jpg', coverSource: 'open-library', spineColor: '#205080' });
  });

  it('gives no colour when none was read, and nothing without a cover', () => {
    expect(coverKeys({ relativePath: 'covers/salt.jpg', source: 'unknown' })).toStrictEqual({
      cover: 'covers/salt.jpg',
      coverSource: 'unknown',
    });
    expect(coverKeys(undefined)).toStrictEqual({});
  });
});
