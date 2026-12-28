import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { until } from '../../../gates/test-kit.ts';
import { isRebuildTrigger, watchVault, type Closeable } from './watch.ts';

describe('isRebuildTrigger', () => {
  it('fires for notes and cover art', () => {
    expect(isRebuildTrigger('Library/The Tidal Engine.md')).toBe(true);
    expect(isRebuildTrigger('Library\\covers\\thing.jpg')).toBe(true);
    expect(isRebuildTrigger('Library/covers/thing.PNG')).toBe(true);
  });

  it('ignores Obsidian’s own directories', () => {
    // .obsidian/ changes on every pane resize and plugin tick — watching it
    // would keep the vault permanently "busy" and rebuild forever.
    expect(isRebuildTrigger('.obsidian/workspace.json')).toBe(false);
    expect(isRebuildTrigger('.obsidian/plugins/x/data.md')).toBe(false);
    expect(isRebuildTrigger('.trash/Deleted.md')).toBe(false);
    expect(isRebuildTrigger('.git/COMMIT_EDITMSG')).toBe(false);
  });

  it('ignores everything that is not a note or a cover', () => {
    expect(isRebuildTrigger('Scratches/Library Export.json')).toBe(false);
    expect(isRebuildTrigger('Library/covers/thing.jpg.crdownload')).toBe(false);
  });

  it.each(['Library/Old', 'Library\\Vol. 2', 'Dr. Seuss', 'Dr.Seuss books', 'covers'])(
    'fires for the folder %s, which can be moved away without a word about its notes',
    (folder) => {
      expect(isRebuildTrigger(folder)).toBe(true);
    },
  );

  it.each(['.obsidian', '.trash\\Old', '.other-plugin/cache/Old', 'Library/.hidden/A.md'])(
    'ignores %s, as the adapter does every name with a dot in front',
    (path) => {
      expect(isRebuildTrigger(path)).toBe(false);
    },
  );

  it('ignores a folder of packages, and no folder that is only named like one', () => {
    expect(isRebuildTrigger('node_modules/a/README.md')).toBe(false);
    expect(isRebuildTrigger('node_modules')).toBe(false);
    expect(isRebuildTrigger('node_modules_notes/A.md')).toBe(true);
  });

  it('fires when the system names no file, which it does when too much changed at once', () => {
    expect(isRebuildTrigger(null)).toBe(true);
    expect(isRebuildTrigger('')).toBe(true);
  });
});

/** Drives the watcher by hand so the tests need no files and no real clock. */
function fakeWatcher() {
  let emit: ((filename: string | null) => void) | undefined;
  let closed = false;
  return {
    factory: (_path: string, listener: (filename: string | null) => void): Closeable => {
      emit = listener;
      return { close: () => (closed = true) };
    },
    change: (filename: string | null = 'Library/A.md') => emit?.(filename),
    get closed() {
      return closed;
    },
  };
}

describe('watchVault', () => {
  it('collapses a burst of saves into one rebuild', async () => {
    vi.useFakeTimers();
    const watcher = fakeWatcher();
    const onChange = vi.fn();

    watchVault('/vault', onChange, { debounceMs: 500, watcher: watcher.factory });

    // Obsidian autosaves while you type; without debouncing one sentence would
    // rebuild dozens of times.
    for (let i = 0; i < 10; i += 1) {
      watcher.change();
      await vi.advanceTimersByTimeAsync(50);
    }
    expect(onChange).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(500);
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('waits for quiet after a change with no name too', async () => {
    vi.useFakeTimers();
    const watcher = fakeWatcher();
    const onChange = vi.fn();

    watchVault('/vault', onChange, { debounceMs: 500, watcher: watcher.factory });
    watcher.change(null);
    await vi.advanceTimersByTimeAsync(499);
    expect(onChange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(onChange).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('does not rebuild for an uninteresting file', async () => {
    vi.useFakeTimers();
    const watcher = fakeWatcher();
    const onChange = vi.fn();

    watchVault('/vault', onChange, { debounceMs: 100, watcher: watcher.factory });
    watcher.change('.obsidian/workspace.json');
    await vi.advanceTimersByTimeAsync(500);

    expect(onChange).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('never runs two rebuilds at once, and picks up a change that arrived mid-run', async () => {
    vi.useFakeTimers();
    const watcher = fakeWatcher();

    // Each rebuild is held until the test lets it finish, so "still going" is
    // a fact of the test and not a length of time.
    const finish: (() => void)[] = [];
    let running = 0;
    let overlapped = false;
    const onChange = vi.fn(async () => {
      running += 1;
      if (running > 1) overlapped = true;
      await new Promise<void>((resolve) => finish.push(resolve));
      running -= 1;
    });

    watchVault('/vault', onChange, { debounceMs: 100, watcher: watcher.factory });

    watcher.change();
    await vi.advanceTimersByTimeAsync(100);
    expect(onChange).toHaveBeenCalledTimes(1);
    // A save lands while the first rebuild is still going.
    watcher.change();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onChange).toHaveBeenCalledTimes(1);

    finish.shift()?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(onChange).toHaveBeenCalledTimes(2);
    finish.shift()?.();
    await vi.advanceTimersByTimeAsync(1000);

    expect(overlapped).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('stops watching when closed', () => {
    const watcher = fakeWatcher();
    const handle = watchVault('/vault', vi.fn(), { watcher: watcher.factory });
    handle.close();
    expect(watcher.closed).toBe(true);
  });
});

describe('watchVault, on a real folder', () => {
  it('rebuilds for a note saved in a folder inside the vault', async () => {
    const vault = await mkdtemp(join(tmpdir(), 'stacks-watch-'));
    const note = join(vault, 'Library', 'A.md');
    await mkdir(join(vault, 'Library'));
    await writeFile(note, 'before');
    const onChange = vi.fn();
    const handle = watchVault(vault, onChange, { debounceMs: 1 });

    try {
      // Saved again until it is seen: the system says nothing when it starts to watch.
      await until(async () => {
        await writeFile(note, String(Math.random()));
        expect(onChange).toHaveBeenCalled();
      });
    } finally {
      handle.close();
      await rm(vault, { recursive: true, force: true });
    }
  });
});
