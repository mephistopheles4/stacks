import { BaseSequencer, type TestSpecification } from 'vitest/node';

/** What is known about one test file: the longest it has taken, and its size. */
export interface TestFileCost {
  /** The longest run seen, in milliseconds, or `undefined` for a file that has not run yet. */
  readonly longest?: number;
  /** Bytes on disk, which stands in for the time until the file has run. */
  readonly size: number;
}

/**
 * The files with the quickest first. A file that has never run goes after every
 * file that has, smallest first.
 */
export function shortestFirst<T>(files: readonly T[], costOf: (file: T) => TestFileCost): T[] {
  return files
    .map((file) => ({ file, cost: costOf(file) }))
    .toSorted(
      (one, other) =>
        (one.cost.longest ?? Infinity) - (other.cost.longest ?? Infinity) ||
        one.cost.size - other.cost.size,
    )
    .map(({ file }) => file);
}

/** The longest run seen of each test file, by path, for the life of this worker. */
const longestSeen = new Map<string, number>();

/**
 * The order the mutation run tests in: quickest file first.
 *
 * Stryker stops at the first test that fails, so the order decides how long a
 * caught mutant takes and which test is named as its killer. Every covering test
 * still runs on a mutant that survives. ⚠️ **Vitest's own order is the longest file first**,
 * which suits files that run side by side. Under Stryker they run one after
 * another, and a mutant a 0.1 s spec catches waited for a 10 s gate.
 *
 * The longest run is kept, not the last one, because a mutant run often runs
 * only a few of a file's tests, or stops early, and looks quick.
 */
export class ShortestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { cache, config } = this.ctx;
    return shortestFirst(files, ({ project, moduleId }) => {
      const key = `${project.name}:${moduleId.slice(config.root.length + 1)}`;
      const last = cache.getFileTestResults(key)?.duration;
      if (last !== undefined) longestSeen.set(key, Math.max(last, longestSeen.get(key) ?? 0));
      return { longest: longestSeen.get(key), size: cache.getFileStats(key)?.size ?? 0 };
    });
  }
}
