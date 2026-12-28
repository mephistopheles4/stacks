export interface KnownOptions {
  /** Options that stand alone. */
  readonly flags: readonly string[];
  /** Options followed by a value. */
  readonly valued?: readonly string[];
}

/**
 * Why a script run by hand will not start with these arguments, or `undefined` when it knows them
 * all. An option it ignored would run something other than what was typed.
 */
export function unknownOptionRefusal(
  command: string,
  known: KnownOptions,
  argv: readonly string[],
): string | undefined {
  const valued = known.valued ?? [];
  const unknown: string[] = [];
  for (let at = 0; at < argv.length; at += 1) {
    const arg = argv[at] ?? '';
    if (valued.includes(arg)) {
      const value = argv[(at += 1)];
      if (value === undefined || value === '' || value.startsWith('--')) {
        return `${command}: ${arg} needs a value, so nothing ran.`;
      }
    } else if (!known.flags.includes(arg)) unknown.push(`"${arg}"`);
  }
  if (unknown.length === 0) return undefined;
  const options = [...known.flags, ...valued.map((name) => `${name} <value>`)];
  return (
    `${command} does not know ${unknown.join(', ')}, so nothing ran.\n` +
    (options.length === 0 ? 'It has no options.' : `Its options are ${options.join(', ')}.`)
  );
}
