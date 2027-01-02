/**
 * Says whether tonight's full run is needed, for the `decide` job of
 * `.github/workflows/metrics.yml`: one line, `run: <why>` or `skip: <why>`.
 *
 *   node scripts/night-plan.ts --event schedule --commit <sha> [--catch-up]
 *
 * ⚠️ `node` and not `tsx`: that job installs nothing, so this file and all it
 * imports may use only Node's own modules and types that can be stripped.
 *
 * The rule is `planNight` in `./lib/night-plan.ts`. This reads the clock and the
 * `metrics` branch for it.
 */
import { parseArgs } from 'node:util';
import { fetchRecords, readRecord } from './lib/metrics-record.ts';
import { lastFullRun, planNight } from './lib/night-plan.ts';

const { values } = parseArgs({
  options: {
    event: { type: 'string' },
    commit: { type: 'string' },
    'catch-up': { type: 'boolean', default: false },
  },
});
const { event, commit } = values;
if (event === undefined || commit === undefined) {
  throw new Error('usage: night-plan.ts --event <event> --commit <sha> [--catch-up]');
}

const fetched = fetchRecords();
const plan = planNight({
  event,
  catchUp: values['catch-up'],
  now: Math.floor(Date.now() / 1000),
  head: commit,
  last: fetched && lastFullRun(fetched.names, (name) => readRecord(fetched.tip, name)),
});
console.log(`${plan.run ? 'run' : 'skip'}: ${plan.why}`);
