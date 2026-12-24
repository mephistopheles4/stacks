import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { lineAsker } from './ask-line.ts';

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
});
