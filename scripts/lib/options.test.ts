import { describe, expect, it } from 'vitest';
import { unknownOptionRefusal } from './options.ts';

const known = { flags: ['--check'], valued: ['--site', '--out'] };
const refusal = (...argv: string[]): string | undefined =>
  unknownOptionRefusal('evals:invented', known, argv);

describe('unknownOptionRefusal', () => {
  it('lets no option, a flag, and an option with its value through', () => {
    expect(refusal()).toBeUndefined();
    expect(refusal('--check')).toBeUndefined();
    expect(refusal('--site', 'a folder', '--check', '--out', 'other')).toBeUndefined();
  });

  it('names what it does not know, the command, and every option there is', () => {
    const said = refusal('--site', 'dist', '--sit', 'other');
    expect(said).toContain('evals:invented does not know "--sit", "other", so nothing ran.');
    expect(said).toContain('--check, --site <value>, --out <value>');
  });

  it.each([['--site'], ['--site', '--out', 'x'], ['--site', '']])(
    'refuses an option without its value (%s %s)',
    (...argv) => {
      expect(refusal(...argv)).toContain('--site needs a value, so nothing ran.');
    },
  );

  it('says so when a command has no option at all', () => {
    expect(unknownOptionRefusal('invented', { flags: [] }, ['--x'])).toContain(
      'It has no options.',
    );
  });
});
