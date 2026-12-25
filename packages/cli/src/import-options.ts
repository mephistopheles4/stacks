import type { ImportOptions } from '@stacks/core';

/** The flags of `stacks import`, as commander hands them over. */
export interface ImportFlags {
  readonly dryRun?: boolean;
  readonly addFormats?: boolean;
}

/**
 * The two flags that decide what an import may write, here so a test can hold
 * them: a slip in either would change notes on a run that promised not to.
 */
export function writeOptions(flags: ImportFlags): Pick<ImportOptions, 'dryRun' | 'addFormats'> {
  return { dryRun: flags.dryRun === true, addFormats: flags.addFormats === true };
}
