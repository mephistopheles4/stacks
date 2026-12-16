/**
 * `preview:fixture`'s decisions (ADR-0165): it refuses `main` and the production
 * branch, takes no branch argument, and deletes only what is the preview branch's.
 */
import { describe, expect, it } from 'vitest';
import { branchRefusal, parsePreviewArgs, PREVIEW_BRANCH } from './preview-fixture.ts';

describe('branchRefusal', () => {
  it('refuses main in every spelling, and the production branch it is told', () => {
    for (const spelling of [
      'main',
      'MAIN',
      ' main ',
      'refs/heads/main',
      'Refs/Heads/Main',
      'master',
    ]) {
      expect(branchRefusal(spelling), spelling).toContain('production');
    }
    expect(branchRefusal('live', 'live')).toContain('production');
    expect(branchRefusal('')).toContain('empty');
  });

  it('allows the constant', () => {
    expect(branchRefusal(PREVIEW_BRANCH)).toBeUndefined();
  });

  it('keeps the constant itself clear of the refusal', () => {
    expect(PREVIEW_BRANCH).toMatch(/^[a-z0-9-]+$/);
    expect(branchRefusal(PREVIEW_BRANCH)).toBeUndefined();
  });
});

describe('parsePreviewArgs', () => {
  it('takes four switches and no branch', () => {
    expect(parsePreviewArgs([])).toEqual({
      probe: false,
      control: false,
      dryRun: false,
      remove: false,
    });
    expect(parsePreviewArgs(['--probe', '--control', '--dry-run'])).toEqual({
      probe: true,
      control: true,
      dryRun: true,
      remove: false,
    });
    expect(parsePreviewArgs(['--delete'])).toMatchObject({ remove: true });
  });

  it('refuses a branch, an unknown switch, a repeat, a control without the probe, and a delete with more', () => {
    for (const bad of [
      ['--branch', 'main'],
      ['--branch=main'],
      ['main'],
      ['--probe', '--probe'],
      ['--control'],
      ['--delete', '--probe'],
    ]) {
      expect(typeof parsePreviewArgs(bad), bad.join(' ')).toBe('string');
    }
  });
});
