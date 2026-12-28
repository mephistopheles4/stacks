import { describe, expect, it } from 'vitest';
import { DEPLOY_OPTIONS, optionRefusal } from './deploy-options.ts';

describe('optionRefusal: the deploy runs only on options it knows', () => {
  it('lets no option and every known one through', () => {
    expect(optionRefusal([])).toBeUndefined();
    expect(optionRefusal(DEPLOY_OPTIONS)).toBeUndefined();
  });

  it.each(['--dry-rn', '--dry-run=true', '--Dry-Run', 'dry-run', '-n', '--', ''])(
    'refuses "%s", naming it and every option there is',
    (typed) => {
      const refusal = optionRefusal(['--any-branch', typed]);
      expect(refusal).toContain(`"${typed}"`);
      for (const option of DEPLOY_OPTIONS) expect(refusal).toContain(option);
    },
  );

  it('names every option it does not know', () => {
    const refusal = optionRefusal(['--first', '--dry-run', '--second']);
    expect(refusal).toContain('"--first", "--second"');
  });
});
