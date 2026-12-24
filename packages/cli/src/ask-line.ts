import { createInterface } from 'node:readline';

/** Asks one question at a time; `undefined` once the input has ended. */
export interface LineAsker {
  readonly ask: (question: string) => Promise<string | undefined>;
  readonly close: () => void;
}

/**
 * `node:readline` with an answer for the end of input: its own `question` never
 * settles when the stream closes, which would leave the command hanging.
 */
export function lineAsker(input: NodeJS.ReadableStream, output: NodeJS.WritableStream): LineAsker {
  const lines = createInterface({ input, output });
  let closed = false;
  lines.once('close', () => {
    closed = true;
  });

  return {
    ask: async (question) =>
      await new Promise((resolve) => {
        if (closed) {
          resolve(undefined);
          return;
        }
        const ended = (): void => {
          resolve(undefined);
        };
        lines.once('close', ended);
        lines.question(question, (answer) => {
          lines.off('close', ended);
          resolve(answer);
        });
      }),
    close: () => {
      lines.close();
    },
  };
}
