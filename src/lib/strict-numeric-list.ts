// Strict numeric parsing for workbench panels (sweep 176 C4).
//
// The panels used to split a pasted list, map Number over it and filter
// the non-finite results away — so "980, abc, 1010" silently computed
// with n=2, and a blank required field became Number("") === 0. These
// helpers keep every token accounted for: callers surface the invalid
// tokens and refuse to compute (or apply) until they are fixed.

export interface StrictNumberList {
  values: number[];
  /** Tokens that are not finite numbers, in input order. */
  invalid: string[];
}

/** Parse a comma/semicolon/whitespace separated list of numbers.
 *  Empty tokens (stray separators) are ignored; anything else that is
 *  not a finite number is reported in `invalid`, never dropped. */
export function parseStrictNumberList(raw: string): StrictNumberList {
  const values: number[] = [];
  const invalid: string[] = [];
  for (const token of raw.split(/[\s,;]+/)) {
    const t = token.trim();
    if (!t) continue;
    const v = Number(t);
    if (Number.isFinite(v)) values.push(v);
    else invalid.push(t);
  }
  return { values, invalid };
}

/** Parse one required numeric field. Blank is invalid (null), never
 *  the 0 that Number("") produces. */
export function parseStrictNumber(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** The alert text for invalid list tokens, or null when there are none. */
export function invalidTokensMessage(invalid: readonly string[], label: string): string | null {
  if (invalid.length === 0) return null;
  const shown = invalid.slice(0, 5).join(", ");
  const more = invalid.length > 5 ? ` and ${invalid.length - 5} more` : "";
  return `${label}: ${invalid.length} value${invalid.length === 1 ? "" : "s"} could not be read as a number (${shown}${more}). Fix or remove ${invalid.length === 1 ? "it" : "them"} — nothing was dropped silently.`;
}
