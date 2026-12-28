/**
 * Which names are records, and in which order a sync imports them.
 *
 * An ordinary unit test, not a gate. The half of `metrics-record.ts` that
 * drives git is reached by G39 (`metrics-freshness`), over scratch repositories.
 *
 * ⚠️ **Nothing here may touch the filesystem**, for the reason in
 * `metrics.test.ts`: Stryker's sandbox is not the repository.
 */

import { describe, expect, it } from 'vitest';
import { parseRecordName, recordsInOrder } from './metrics-record.ts';

const FIRST = '1787145048-f8bd379803f2.prom';
const SECOND = '1787146512-f8bd379803f2.prom';
const THIRD = '1787158309-9ceada9fafb4.prom';
const LOCAL = '1787183900-edge.prom';

describe('parseRecordName', () => {
  it('reads the timestamp a filename leads with', () => {
    expect(parseRecordName(FIRST)?.timestamp).toBe(1_787_145_048);
  });

  it('reads the local probe rows too, which carry no commit', () => {
    // Surface D's rows live in the same store and sort by the same key. They
    // are never on the branch, so `edge` stands where a sha does.
    expect(parseRecordName(LOCAL)?.timestamp).toBe(1_787_183_900);
    expect(parseRecordName(LOCAL)?.source).toBe('edge');
  });

  it('refuses anything that is not a record', () => {
    // A directory listing carries whatever anybody committed. A name this
    // cannot date has no place in a timestamp-ordered import, and guessing one
    // would put its samples at the wrong hour forever.
    expect(parseRecordName('README.md')).toBeUndefined();
    expect(parseRecordName('metrics.prom')).toBeUndefined();
    expect(parseRecordName('1787145048-f8bd379803f2.txt')).toBeUndefined();
  });
});

describe('recordsInOrder', () => {
  it('orders by time, not by the order the listing arrived in', () => {
    // promtool appends as it parses, so a document whose samples run backwards
    // is a rejected file rather than a re-ordered one.
    expect(recordsInOrder([THIRD, LOCAL, FIRST, SECOND])).toEqual([FIRST, SECOND, THIRD, LOCAL]);
  });

  it('leaves out a name it cannot date', () => {
    expect(recordsInOrder(['notes.md', FIRST])).toEqual([FIRST]);
  });

  it('keeps two records written in the same second, in one fixed order', () => {
    const sameSecond = '1787145048-9ceada9fafb4.prom';
    expect(recordsInOrder([FIRST, sameSecond])).toEqual([sameSecond, FIRST]);
    expect(recordsInOrder([sameSecond, FIRST])).toEqual([sameSecond, FIRST]);
  });
});
