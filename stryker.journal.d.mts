/** What `stryker.journal.mjs` exports, for the spec that imports it. */
export class JournalReporter {
  onDryRunCompleted(event: {
    result: { tests: readonly { id: string; name: string; fileName?: string }[] };
  }): void;
  onMutantTested(result: object): void;
  wrapUp(): void;
}
