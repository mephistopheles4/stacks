import { describe, expect, it } from 'vitest';
import { writeOptions } from './import-options.ts';

describe('writeOptions', () => {
  it.each([
    [{}, { dryRun: false, addFormats: false }],
    [{ addFormats: true }, { dryRun: false, addFormats: true }],
    [{ dryRun: true }, { dryRun: true, addFormats: false }],
  ])('turns the flags %o into %o', (flags, wanted) => {
    expect(writeOptions(flags)).toEqual(wanted);
  });
});
