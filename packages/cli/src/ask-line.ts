import { createInterface, type Interface } from 'node:readline';

/** Asks one question at a time; `undefined` once the input has ended. */
export interface LineAsker {
  readonly ask: (question: string) => Promise<string | undefined>;
  readonly close: () => void;
}

/** An asker, or nothing when nobody may be asked: a dry run, or no terminal to answer in. */
export function terminalAsker(
  input: NodeJS.ReadableStream & { readonly isTTY?: boolean },
  output: NodeJS.WritableStream,
  dryRun: boolean,
): LineAsker | undefined {
  return dryRun || input.isTTY !== true ? undefined : lineAsker(input, output);
}

/**
 * `node:readline` with an answer for the end of input: its own `question` never
 * settles when the stream closes, which would leave the command hanging.
 *
 * Opened at the first question. An open one takes Ctrl-C for itself, so opened
 * any earlier it would keep the owner from stopping the search.
 */
export function lineAsker(input: NodeJS.ReadableStream, output: NodeJS.WritableStream): LineAsker {
  let opened: Interface | undefined;
  let closed = false;
  const open = (): Interface => {
    const lines = createInterface({ input, output });
    lines.once('close', () => {
      closed = true;
    });
    return lines;
  };

  return {
    ask: async (question) =>
      await new Promise((resolve) => {
        if (closed) {
          resolve(undefined);
          return;
        }
        const lines = (opened ??= open());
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
      opened?.close();
    },
  };
}
