/**
 * Values that reach a PostgREST filter are user text, so the characters that
 * filter syntax reads are escaped before interpolation. Backslash goes first,
 * so a value cannot escape our escape.
 */

/** For an ilike pattern: percent and underscore are wildcards, backslash is the escape. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

/** For an or() string: a comma separates conditions and a percent is a wildcard. */
export function escapeOrValue(value: string): string {
  return value.replace(/[\\%_,]/g, (match) => `\\${match}`);
}
