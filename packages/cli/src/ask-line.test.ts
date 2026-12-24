import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { lineAsker, terminalAsker } from './ask-line.ts';

describe('lineAsker', () => {
  it('answers each question with one line, then undefined once the input ends', async () => {
    const input = new PassThrough();
    const asker = lineAsker(input, new PassThrough());

    const first = asker.ask('swap? ');
    input.write('y\n');
    expect(await first).toBe('y');

    // Ended while a question waits: Node's own `question` would never settle.
    const second = asker.ask('swap? ');
    input.end();
    expect(await second).toBeUndefined();
    expect(await asker.ask('swap? ')).toBeUndefined();
    asker.close();
  });

  it('leaves the input alone until the first question', async () => {
    const input = new PassThrough();
    const asker = lineAsker(input, new PassThrough());
    expect(input.listenerCount('data')).toBe(0);

    const first = asker.ask('swap? ');
    expect(input.listenerCount('data')).toBeGreaterThan(0);
    input.write('n\n');
    expect(await first).toBe('n');
    asker.close();
  });
});

describe('terminalAsker', () => {
  it.each([
    { isTTY: true, dryRun: false, asks: true },
    { isTTY: true, dryRun: true, asks: false },
    { isTTY: false, dryRun: false, asks: false },
    { isTTY: undefined, dryRun: false, asks: false },
  ])('terminal $isTTY, dry run $dryRun: asks $asks', ({ isTTY, dryRun, asks }) => {
    const input = Object.assign(new PassThrough(), isTTY === undefined ? {} : { isTTY });
    expect(terminalAsker(input, new PassThrough(), dryRun) !== undefined).toBe(asks);
  });
});
