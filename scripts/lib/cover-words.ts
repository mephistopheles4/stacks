/**
 * What to say about a cover check that found nothing stale.
 *
 * "Nothing stale" is also the answer when nothing was compared, so the words
 * claim only what was. `edge-probe.ts` returns the verdict and says nothing;
 * `deploy:site` and `trend:sync` each have their own words here. Both return
 * `undefined` when a cover is stale: that message is the caller's.
 */

import type { CheckedCovers } from './edge-probe.ts';

export interface CoverWords {
  level: 'log' | 'warn';
  text: string;
}

function comparedCount(answer: CheckedCovers): number {
  return answer.checked - answer.uncomparable.length;
}

/**
 * A library that names no cover is an ordinary one, so it gets a plain line. One
 * that names covers of which none is in the build, or none came back as an
 * image, gets a warning.
 */
function nothingCompared(answer: CheckedCovers, named: number): CoverWords {
  if (named === 0) return { level: 'log', text: 'no covers to compare' };
  const why =
    answer.checked === 0
      ? `the library names ${String(named)} cover(s) and none of them is in the build`
      : `compared 0 of ${String(answer.checked)} cover(s)`;
  return {
    level: 'warn',
    text: `! ${why}, so this says nothing about the covers the site is serving`,
  };
}

/**
 * `named` is how many covers the library names, in the build or not.
 *
 * `buildIsLive` is whether the page itself answered with this build's stamp.
 * Matching covers cannot stand in for it: most keep their bytes from one build
 * to the next, so they also match while the site serves the previous one.
 */
export function deployCoverWords(
  answer: CheckedCovers,
  named: number,
  buildIsLive: boolean,
): CoverWords | undefined {
  if (answer.stale.length > 0) return undefined;

  const compared = comparedCount(answer);
  if (compared === 0) {
    const words = nothingCompared(answer, named);
    return words.level === 'warn' ? { ...words, text: `\n${words.text}` } : words;
  }

  const counted = `checked ${String(compared)} of ${String(answer.checked)} cover(s) live`;
  if (answer.uncomparable.length > 0) {
    return {
      level: 'log',
      text: `${counted} — those ${String(compared)} match this build, and the other ${String(answer.uncomparable.length)} were not compared`,
    };
  }
  return {
    level: 'log',
    text: `${counted} — ${buildIsLive ? 'the site is serving this build' : 'all of them match this build'}`,
  };
}

export function syncCoverWords(answer: CheckedCovers, named: number): CoverWords | undefined {
  if (answer.stale.length > 0) return undefined;

  const compared = comparedCount(answer);
  if (compared === 0) {
    const words = nothingCompared(answer, named);
    return words.level === 'log' ? { ...words, text: `  ${words.text}` } : words;
  }
  return {
    level: 'log',
    text: `  ${String(compared)} of ${String(answer.checked)} cover(s) match this build`,
  };
}
