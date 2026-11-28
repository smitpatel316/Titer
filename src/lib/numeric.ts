// Single source of truth for "is this cell a number?".
//
// The UI uses it to decide which columns to offer to an analysis and which points
// to plot; the stats code uses it to decide which values to hand to R. They MUST
// agree, or the UI would enable a test on data the stats then silently drop.

/** Accepted cell formats: an optional sign, digits with an optional decimal point
 *  (".5", "2." too), an optional exponent. Anything else is text: a decimal comma
 *  ("1,5") is offered a conversion from the table's right-click menu. */
const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** Parse one raw cell into a number, or null if blank/non-numeric (or too large to be
 *  one, as "1e999"). Coerces defensively: the spreadsheet engine may hand us numbers,
 *  not just strings. */
export function parseCell(cell: string | null): number | null {
  const s = cell == null ? "" : String(cell).trim();
  const n = s && NUMERIC.test(s) ? Number(s) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** A computed number as a cell holds it: the exact shortest decimal that
 *  parses back to the same double (`String(number)`), never a rounded one.
 *  The old rule here was 10 significant figures — readable, and far finer
 *  than any analysis needs at ordinary magnitudes — but at 1e13 it erases
 *  everything below the thousands place: 10000000000000.01 stored as
 *  "10000000000000" (5 ULP lost), a value 1 ULP above 1e13 collapsed to 1e13,
 *  and a simulated N(1e13, 0.01) column came out constant. Any lossy snap
 *  destroys genuine detail at some magnitude, and no numeric rule can tell
 *  float dust (0.30000000000000004, 1 ULP from 0.3) from a genuine 1-ULP
 *  difference — so the cell stores the exact double and leaves rounding to
 *  the display layer (decimals settings, format.ts). The dust costs nothing
 *  analytically: it parses to a double 1 ULP from the intended decimal. */
export function formatCellNumber(value: number): string {
  return String(value);
}
