import type { BookRecord, VaultAdapter } from '@stacks/core';
import { notChanged } from './enrich-report.ts';

/**
 * What `stacks order --renumber` does to the notes, apart from the command so a
 * test can call it.
 *
 * It writes over a number, on purpose. It does not write over a `shelf_order`
 * that holds anything else: that is something the owner wrote (ADR-0278).
 * Returns the closing lines.
 */
export async function renumber(
  vault: Pick<VaultAdapter, 'keysWithValues' | 'updateBook'>,
  shelved: readonly BookRecord[],
  options: {
    readonly step: number;
    readonly dryRun: boolean;
    readonly print: (line: string) => void;
  },
): Promise<string> {
  let written = 0;
  const refused: string[] = [];

  for (const [index, book] of shelved.entries()) {
    const shelfOrder = (index + 1) * options.step;
    if (book.shelfOrder === shelfOrder) continue;

    try {
      const held = await vault.keysWithValues(book.sourcePath);
      if (held === undefined) {
        refused.push(book.title);
      } else if (book.shelfOrder === undefined && held.has('shelf_order')) {
        options.print(
          `  ! ${book.title} — left alone: shelf_order holds a value Stacks cannot read`,
        );
      } else if (options.dryRun) {
        options.print(`  ${String(shelfOrder).padStart(4)}  ${book.title}`);
        written += 1;
      } else if (await vault.updateBook(book.sourcePath, { shelf_order: shelfOrder })) {
        written += 1;
      } else {
        refused.push(book.title);
      }
    } catch (error) {
      options.print(
        `  ! ${book.title} — ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  return (
    `\n${options.dryRun ? 'would renumber' : 'renumbered'} ${String(written)} of ` +
    `${String(shelved.length)} book(s), in steps of ${String(options.step)}\n` +
    'leaving gaps so a book can be slotted in with a number between two others' +
    notChanged(refused)
  );
}
