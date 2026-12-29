/**
 * What `deploy:site` and `trend:sync` may say about a cover check that found
 * nothing stale. Both scripts run on import, so their words are tested here.
 */

import { describe, expect, it } from 'vitest';
import { deployCoverWords, syncCoverWords } from './cover-words.ts';
import type { CheckedCovers } from './edge-probe.ts';

function answer(checked: number, uncomparable: number, stale = 0): CheckedCovers {
  return {
    kind: 'checked',
    checked,
    stale: Array.from({ length: stale }, (_, at) => ({
      cover: `covers/stale-${String(at)}.jpg`,
      served: 1,
      built: 2,
    })),
    uncomparable: Array.from({ length: uncomparable }, (_, at) => `covers/page-${String(at)}.jpg`),
  };
}

describe('deployCoverWords', () => {
  it('says the site serves this build when every cover matched and the page is this build', () => {
    expect(deployCoverWords(answer(5, 0), 5, true)).toEqual({
      level: 'log',
      text: 'checked 5 of 5 cover(s) live — the site is serving this build',
    });
  });

  it('claims only the covers when the page was not confirmed to be this build', () => {
    // Covers keep their bytes between builds, so they can all match an old one.
    expect(deployCoverWords(answer(5, 0), 5, false)).toEqual({
      level: 'log',
      text: 'checked 5 of 5 cover(s) live — all of them match this build',
    });
  });

  it('counts the matches and claims nothing about the rest when some were not compared', () => {
    expect(deployCoverWords(answer(5, 2), 5, true)).toEqual({
      level: 'log',
      text: 'checked 3 of 5 cover(s) live — those 3 match this build, and the other 2 were not compared',
    });
  });

  it.each([
    ['none came back as an image', answer(5, 5), 'compared 0 of 5 cover(s)'],
    [
      'none of the covers the library names is in the build',
      answer(0, 0),
      'the library names 5 cover(s) and none of them is in the build',
    ],
  ])('warns that nothing was compared when %s', (_, covers, why) => {
    expect(deployCoverWords(covers, 5, true)).toEqual({
      level: 'warn',
      text: `\n! ${why}, so this says nothing about the covers the site is serving`,
    });
  });

  it('says plainly that there is nothing to compare when the library names no cover', () => {
    expect(deployCoverWords(answer(0, 0), 0, true)).toEqual({
      level: 'log',
      text: 'no covers to compare',
    });
  });

  it.each([0, 2])('leaves stale covers to the caller, with %i not compared', (uncomparable) => {
    expect(deployCoverWords(answer(5, uncomparable, 1), 5, true)).toBeUndefined();
  });
});

describe('syncCoverWords', () => {
  it.each([
    [0, '  5 of 5 cover(s) match this build'],
    [2, '  3 of 5 cover(s) match this build'],
  ])('counts the matches with %i not compared', (uncomparable, text) => {
    expect(syncCoverWords(answer(5, uncomparable), 5)).toEqual({ level: 'log', text });
  });

  it.each([
    ['none came back as an image', answer(5, 5), 'compared 0 of 5 cover(s)'],
    [
      'none of the covers the library names is in the build',
      answer(0, 0),
      'the library names 5 cover(s) and none of them is in the build',
    ],
  ])('warns that nothing was compared when %s', (_, covers, why) => {
    expect(syncCoverWords(covers, 5)).toEqual({
      level: 'warn',
      text: `! ${why}, so this says nothing about the covers the site is serving`,
    });
  });

  it('says plainly that there is nothing to compare when the library names no cover', () => {
    expect(syncCoverWords(answer(0, 0), 0)).toEqual({
      level: 'log',
      text: '  no covers to compare',
    });
  });

  it('leaves stale covers to the caller', () => {
    expect(syncCoverWords(answer(5, 2, 1), 5)).toBeUndefined();
  });
});
