import type { ImportOutcome, ImportResult } from '@stacks/core';

/**
 * What `stacks import` prints, as lines: a value for `enrich-report.ts`'s
 * reason, so a test can hold it without loading the CLI.
 */
export function importReport(result: ImportResult, options: { dryRun: boolean }): string[] {
  const states = result.outcomes.map((o) => (o.kind === 'duplicate' ? o.format?.state : undefined));
  const waiting = states.filter((state) => state === 'would-add').length;
  const changed = states.filter((state) => state === 'added').length;

  const lines = [
    ...result.outcomes.flatMap(outcomeLines),
    '',
    `${options.dryRun ? 'would add' : 'added'} ${result.added}, ` +
      `skipped ${result.duplicates} already shelved` +
      (result.failed > 0 ? `, ${result.failed} failed` : ''),
  ];
  if (changed > 0) lines.push(`added formats to ${changed} note(s) already shelved`);
  if (waiting > 0) {
    lines.push(
      `${waiting} note(s) already shelved could gain a format, and none was changed`,
      '  check each pair of titles above, then run again with --add-formats to write them',
    );
  }
  return lines;
}

function outcomeLines(outcome: ImportOutcome): string[] {
  switch (outcome.kind) {
    case 'added':
      return [`  + ${outcome.title}`];
    case 'would-add':
      return [`  + ${outcome.title}  (dry run)`];
    case 'failed':
      return [`  ! ${outcome.title}  — ${outcome.reason}`];
    case 'duplicate': {
      const line = `  = ${outcome.title}  — already shelved as "${outcome.existing}"`;
      return outcome.format === undefined ? [line] : [line, `      ${formatLine(outcome.format)}`];
    }
  }
}

function formatLine({ state, formats }: NonNullable<Duplicate['format']>): string {
  const names = formats.join(', ');
  switch (state) {
    case 'would-add':
      return `would add to its formats: ${names}`;
    case 'added':
      return `added to its formats: ${names}`;
    case 'by-hand':
      return `its note does not say how you own it, so add the line by hand, such as: formats: [physical, ${names}]`;
    case 'wishlist':
      return `on your wishlist, so ${names} was not added to its formats`;
    case 'refused':
      return `could not add ${names} to its formats: add it by hand`;
  }
}

type Duplicate = Extract<ImportOutcome, { kind: 'duplicate' }>;
