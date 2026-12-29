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

/** Why the covers that were not compared were not, one reason each. */
function leftOut(answer: CheckedCovers, named: number): string[] {
  const missing = named - answer.checked;
  return [
    ...(answer.uncomparable.length > 0
      ? [`${String(answer.uncomparable.length)} not served as an image`]
      : []),
    ...(missing > 0 ? [`${String(missing)} not in the build`] : []),
  ];
}

/** A library that names no cover is an ordinary one, so it gets no warning. */
function nothingCompared(answer: CheckedCovers, named: number): CoverWords {
  if (named === 0) return { level: 'log', text: 'no covers to compare' };
  return {
    level: 'warn',
    text:
      `! compared 0 of ${String(named)} cover(s): ${leftOut(answer, named).join(', ')}.\n` +
      '  This says nothing about the covers the site is serving.',
  };
}

/**
 * `named` is how many different covers the library names, in the build or not.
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

  const counted = `checked ${String(compared)} of ${String(named)} cover(s) live`;
  const rest = leftOut(answer, named);
  if (rest.length > 0) {
    return {
      level: 'log',
      text: `${counted} — ${[`${String(compared)} match this build`, ...rest].join(', ')}`,
    };
  }
  return {
    level: 'log',
    text: `${counted} — ${buildIsLive ? 'the site is serving this build' : 'all of them match this build'}`,
  };
}

/** `named` as in `deployCoverWords`. */
export function syncCoverWords(answer: CheckedCovers, named: number): CoverWords | undefined {
  if (answer.stale.length > 0) return undefined;

  const compared = comparedCount(answer);
  if (compared === 0) {
    const words = nothingCompared(answer, named);
    return words.level === 'log' ? { ...words, text: `  ${words.text}` } : words;
  }
  const matched = `${String(compared)} of ${String(named)} cover(s) match this build`;
  return { level: 'log', text: `  ${[matched, ...leftOut(answer, named)].join(', ')}` };
}
