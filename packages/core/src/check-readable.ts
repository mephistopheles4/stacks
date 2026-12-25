import type { VaultAdapter } from './adapters/vault-adapter.ts';

export class UnreadableNotesError extends Error {}

/**
 * Stops a command that adds books while the vault holds a note that cannot be read.
 *
 * The duplicate check compares titles and ISBNs, and such a note gives it neither, so the book being
 * added could be that one. The note is named and never guessed at.
 */
export async function checkReadable(vault: VaultAdapter): Promise<void> {
  const notes = await vault.unreadableNotes();
  if (notes.length === 0) return;
  throw new UnreadableNotesError(
    `nothing was added: the duplicate check cannot read ${notes.join(', ')}. ` +
      'Fix the properties at the top, or save it as UTF-8, then run this again',
  );
}
