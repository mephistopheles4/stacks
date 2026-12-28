import type { BackfillResult } from '@stacks/core';
import { notChanged } from './enrich-report.ts';

/** What `stacks covers` prints about each cover's source, with `--backfill` or without. */
export function backfillReport(
  result: BackfillResult,
  options: { readonly backfill: boolean; readonly dryRun: boolean },
): string {
  const lines: string[] = [];
  const refused: string[] = [];

  for (const outcome of result.outcomes) {
    if (outcome.kind === 'recorded') {
      lines.push(`  ${outcome.source.padEnd(14)} ${outcome.title}`);
    } else if (outcome.kind === 'already-known') {
      lines.push(`  ${outcome.source.padEnd(14)} ${outcome.title}   (already recorded)`);
    } else if (outcome.kind === 'unreadable') {
      lines.push(`  ${'?'.padEnd(14)} ${outcome.title}   (cover missing or unreadable)`);
    } else if (outcome.kind === 'kept') {
      lines.push(
        `  ${'?'.padEnd(14)} ${outcome.title}   (left alone: cover_source holds a value Stacks cannot read)`,
      );
    } else if (outcome.kind === 'refused') {
      refused.push(outcome.title);
    }
  }

  const counts = [...result.bySource].sort((a, b) => b[1] - a[1]);
  if (counts.length > 0) {
    lines.push('', ...counts.map(([source, n]) => `  ${String(n).padStart(4)}  ${source}`));
  }

  if (!options.backfill) {
    lines.push(
      `\n${String(result.recorded)} book(s) have no cover_source.`,
      'run with --backfill to record it, inferred from each cover image',
    );
  } else {
    const verb = options.dryRun ? 'would record' : 'recorded';
    lines.push(`\n${verb} cover_source on ${String(result.recorded)} book(s)`);
    if (!options.dryRun && result.recorded > 0) {
      // Said out loud, because it is a guess written into files the owner
      // edits by hand, and it will outlive anyone's memory of this run.
      lines.push('inferred from image dimensions, not observed at download time');
    }
  }

  return lines.join('\n') + notChanged(refused);
}
