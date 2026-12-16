// Per-destination parse generations for applyProjectText (use-document.ts).
// A worker parse is async now, so a result must be discarded when a newer
// open into the SAME destination superseded it — but independent opens
// (one file per new tab) must not supersede each other. The window-wide
// counter this replaces let opening file B in a new tab silently discard
// file A's valid parse for its own new tab, and the failed open then
// closed A's tab.
//
// A load aimed at a tab carries that tab's id as its key. A load with no
// tab aims at the active tab (its landing follows the active tab), so it
// shares ACTIVE_PARSE_KEY — and a tab-aimed load also supersedes the
// active bucket, because an in-flight active-aimed load would otherwise
// land in the tab the new open just activated. The reverse is safe: an
// active-aimed load never supersedes a tab-aimed one, whose landing tab
// is explicit.

/** The destination key of a load aimed at the active tab. */
export const ACTIVE_PARSE_KEY = "\0active";

export class ParseGenerations {
  private gens = new Map<string, number>();

  /** Begin a parse for `key`, superseding any earlier parse for it (and,
   *  for a tab-aimed load, any active-aimed one). Returns the generation
   *  token to check against `isCurrent` when the parse finishes. */
  begin(key: string): number {
    const gen = (this.gens.get(key) ?? 0) + 1;
    this.gens.set(key, gen);
    if (key !== ACTIVE_PARSE_KEY) this.gens.set(ACTIVE_PARSE_KEY, (this.gens.get(ACTIVE_PARSE_KEY) ?? 0) + 1);
    return gen;
  }

  /** Whether `gen` is still the latest generation begun for `key`. */
  isCurrent(key: string, gen: number): boolean {
    return this.gens.get(key) === gen;
  }
}
