import { describe, expect, it } from 'vitest';
import { MAX_GAP_DAYS } from './floors.ts';
import { STALE_AFTER_DAYS } from './metrics-read.ts';
import { lastFullRun, planNight, type NightInput } from './night-plan.ts';

const HOUR = 3600;
const ENDED = 1_800_000_000;

/** A scheduled night slot, 21 hours after a healthy full run on the same commit. */
const night = (over: Partial<NightInput> = {}): NightInput => ({
  event: 'schedule',
  catchUp: false,
  now: ENDED + 21 * HOUR,
  head: 'aaa',
  last: { at: ENDED, commit: 'aaa' },
  ...over,
});

const hoursOn = (hours: number): number => ENDED + hours * HOUR;

describe('planNight — whether a scheduled night runs', () => {
  it('skips a commit that was measured the night before, and says why', () => {
    const plan = planNight(night());
    expect(plan.run).toBe(false);
    expect(plan.why).toContain('main has not moved');
    expect(plan.why).toContain('21 hours old');
  });

  it('runs when main has moved', () => {
    expect(planNight(night({ head: 'bbb' })).run).toBe(true);
  });

  it('leaves what has merged to the next night when this is the catch-up slot', () => {
    const plan = planNight(night({ head: 'bbb', catchUp: true, now: hoursOn(5) }));
    expect(plan.run).toBe(false);
    expect(plan.why).toContain('the next night');
  });

  it.each([true, false])('measures again at 36 hours and not before (catch-up: %s)', (catchUp) => {
    const before = planNight(night({ catchUp, now: hoursOn(36) - 1 }));
    expect(before.run).toBe(false);
    expect(before.why).toContain('35 hours old');
    expect(planNight(night({ catchUp, now: hoursOn(36) })).run).toBe(true);
  });

  it('always runs when asked for by hand', () => {
    expect(planNight(night({ event: 'workflow_dispatch' })).run).toBe(true);
  });

  it('runs when it cannot tell', () => {
    expect(planNight(night({ last: undefined })).run).toBe(true);
    expect(planNight(night({ last: { at: ENDED } })).run).toBe(true);
    expect(planNight(night({ now: hoursOn(-1) })).run).toBe(true);
  });

  it('leaves room for one failed night before the 3-day limits', () => {
    // An unchanged main. Two slots a day, each up to 6 hours late, for every hour a
    // healthy run can end at. The first run asked for fails, and each takes 5.5 hours.
    const limit = Math.min(STALE_AFTER_DAYS, MAX_GAP_DAYS) * 24;
    const late = [0, 3, 6];
    const ends: number[] = [];
    for (let ended = 0; ended < 12; ended += 0.5) {
      for (const first of late)
        for (const second of late)
          for (const third of late) {
            const lateness = [first, second, third];
            const starts = [12, 24, 36, 48, 60, 72].map(
              (slot, index) => slot - ended + (lateness[index % 3] ?? 0),
            );
            const runs = starts.filter(
              (at, index) => planNight(night({ catchUp: index % 2 === 0, now: hoursOn(at) })).run,
            );
            ends.push((runs[1] ?? Infinity) + 5.5);
          }
    }
    expect(Math.max(...ends)).toBeLessThanOrEqual(limit);
  });
});

describe('lastFullRun — the newest healthy run that scored', () => {
  const record = (at: number, commit: string, ok: 0 | 1, scored: boolean) =>
    [
      `stacks_run_ok ${String(ok)} ${String(at)}`,
      `stacks_run_info{commit="${commit}",event="schedule"} 1 ${String(at)}`,
      ...(scored ? [`stacks_trend_mutation_score{scope="core"} 0.9 ${String(at)}`] : []),
      '# EOF',
    ].join('\n');
  const files = new Map([
    ['100-aaa.prom', record(100, 'older', 1, true)],
    ['200-bbb.prom', record(200, 'good', 1, true)],
    ['300-ccc.prom', record(300, 'failed', 0, true)],
    ['400-ddd.prom', record(400, 'merge', 1, false)],
  ]);
  const read = (name: string) => files.get(name);

  it('passes over a failed night that scored, and a merge that did not', () => {
    expect(lastFullRun([...files.keys()], read)).toEqual({ at: 200, commit: 'good' });
  });

  it('answers nothing when no run was both', () => {
    expect(lastFullRun(['400-ddd.prom', '500-unreadable.prom'], read)).toBeUndefined();
  });
});
