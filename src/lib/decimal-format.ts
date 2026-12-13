// Per-column decimal places (seq 333, Prism 11 "Change decimal format").
//
// Display-only: a column's setting says how many decimals the grid shows
// for its numbers; the stored values keep full precision, and the focused
// cell expands to them. Analyses, graphs and export use full stored
// precision. Clipboard text uses full precision by default and can use
// the displayed decimal places when enabled in Preferences.
//
// The setting lives on the column, keyed by column name like `widths`, so
// it follows a rename and goes with a deleted column, and survives a .hlx
// save/load round-trip (see project-file.ts DATA_KEYS).
import { parseCell } from "./numeric";
import type { TableData, TableType } from "../store/types";

/** The decimal separator: the character between the whole and fractional
 *  parts when a number is entered, pasted, displayed, copied or exported
 *  as text. Stored values always keep "." (canonical). */
export type DecimalSeparator = "." | ",";

/** Most decimals Prism lets a column show (the axis number format from
 *  seq 220 clamps to the same bound). */
export const MAX_DECIMAL_PLACES = 15;

/** `n` as a usable decimal-places count: an integer, 0–15. */
export function clampDecimalPlaces(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_DECIMAL_PLACES, Math.floor(n))) : 0;
}

/** The decimals a column shows, if it has a setting. */
export function decimalPlacesOf(data: TableData, columnName: string): number | undefined {
  return data.decimals?.[columnName];
}

/** Sets column `columnName`'s decimal places, or (undefined) clears it back
 *  to full precision. The record is dropped when it empties. */
export function setDecimalPlaces(data: TableData, columnName: string, places: number | undefined): TableData {
  const { [columnName]: _, ...decimals } = data.decimals ?? {};
  if (places !== undefined) decimals[columnName] = clampDecimalPlaces(places);
  return { ...data, decimals: Object.keys(decimals).length ? decimals : undefined };
}

/** Whether the table type offers a decimal-places control: Prism doesn't
 *  offer it on contingency tables or on a survival table's Y columns. */
export function decimalsSupported(type: TableType): boolean {
  return type !== "contingency" && type !== "survival";
}

/** A stored cell as the grid shows it: numeric cells round to `places`
 *  (when set) and take the separator; text, blanks and non-numbers pass
 *  through untouched, so a row title like "2024" is never reformatted by
 *  accident — the grid only calls this for columns with a setting, and
 *  never for column 0. */
export function formatDecimalCell(
  value: string | null,
  places: number | undefined,
  separator: DecimalSeparator,
): string {
  if (value == null) return "";
  const n = parseCell(value);
  if (n === null) return value;
  const shown = places === undefined ? value : n.toFixed(clampDecimalPlaces(places));
  return separator === "," ? shown.replace(".", ",") : shown;
}

/** What the grid shows for one cell: the full stored digits when the cell
 *  is focused, the rounded display otherwise. */
export function displayCellValue(
  value: string | null,
  places: number | undefined,
  separator: DecimalSeparator,
  focused: boolean,
): string {
  return focused ? (value ?? "") : formatDecimalCell(value, places, separator);
}

// A number written with a decimal comma ("1,5", "-2,75", "1,5e3"): the
// entry form of a number when the separator is a comma.
const COMMA_NUMBER = /^[+-]?(\d+,\d*|,\d+)([eE][+-]?\d+)?$/;

/** A typed or pasted cell as it is stored: with a comma separator, a
 *  decimal comma becomes the canonical point, so the value parses
 *  everywhere; anything else (text, a period separator) stores as typed. */
export function normalizeDecimalInput(value: string, separator: DecimalSeparator): string {
  return separator === "," && COMMA_NUMBER.test(value.trim()) ? value.trim().replace(",", ".") : value;
}

// ── Decimal-comma detection in point mode (seq 728) ─────────────────────
//
// With a period separator, a typed or pasted "1,5" stores as text and
// silently drops out of every analysis — a data-entry trap for European
// collaborators. Detection finds the cells that read as decimal-comma
// numbers so the grid can offer a one-click convert. The guard: a bare
// thousands group ("1,234", "12,345") is never taken for a decimal comma
// on its own — three digits after the comma with a short integer part
// reads as grouping, not a fraction. An exponent ("4,096e+007") or
// European thousands dots ("1.234,5") disambiguate, as does a fourth
// digit on either side of the comma.

const DECIMAL_COMMA = /^[+-]?(?:\d{1,3}(?:\.\d{3})+,\d+|\d+,\d+|,\d+)(?:[eE][+-]?\d+)?$/;
const AMBIGUOUS_THOUSANDS = /^[+-]?\d{1,3},\d{3}$/;

/** `value` with its decimal comma read as the canonical point, or null
 *  when it isn't a decimal-comma number (text, a point number, or a bare
 *  thousands group — see above). */
export function decimalCommaToPoint(value: string): string | null {
  const t = value.trim();
  if (!DECIMAL_COMMA.test(t) || AMBIGUOUS_THOUSANDS.test(t)) return null;
  const normalized = t.replace(/\.(?=\d{3}(?:\.|,))/g, "").replace(",", ".");
  return parseCell(normalized) === null ? null : normalized;
}

/** One stored cell that reads as a decimal-comma number, and what the
 *  one-click convert would store instead. */
export interface CommaDecimalCell {
  r: number;
  c: number;
  value: string;
  converted: string;
}

/** Every data cell of `data` that reads as a decimal-comma number.
 *  Column 0 holds row titles — labels, never converted — and a
 *  calculated column's values are materialized from its formula, so
 *  both are skipped. A Multiple Variables column the user typed by
 *  hand as categorical or label is skipped too (sweep 118): its cells
 *  are level identities / IDs, and rewriting "1,5" to "1.5" merges
 *  levels and orphans level-order entries — the label corruption the
 *  column-0 skip exists to prevent, one column over. An AUTO-detected
 *  categorical does not skip: comma text is exactly what auto-detect
 *  reads as categorical, so skipping it would block the convert the
 *  banner exists to offer. */
export function commaDecimalCells(data: TableData): CommaDecimalCell[] {
  const calculated = new Set((data.calculated ?? []).map((v) => v.name));
  const manualLabels = new Set(
    Object.entries(data.variableTypes ?? {})
      .filter(([, info]) => info.manual && info.type !== "continuous")
      .map(([name]) => name),
  );
  const found: CommaDecimalCell[] = [];
  data.rows.forEach((row, r) => {
    row.forEach((cell, c) => {
      if (c === 0 || cell === null || calculated.has(data.columns[c]) || manualLabels.has(data.columns[c]))
        return;
      const converted = decimalCommaToPoint(cell);
      if (converted !== null) found.push({ r, c, value: cell, converted });
    });
  });
  return found;
}

// ── The separator preference (per Mac, like the theme and print settings) ──

export const DECIMAL_SEPARATOR_KEY = "titer.decimal-separator";

/** The event the Preferences dialog dispatches after changing the
 *  separator, so the grid re-reads it at once. */
export const DECIMAL_SEPARATOR_CHANGED_EVENT = "titer:decimal-separator-changed";

/** The stored separator, or "." when nothing (or nothing usable) is
 *  stored. Never throws (no localStorage in tests, private mode, or a
 *  quota error all read as "."). */
export function loadDecimalSeparator(): DecimalSeparator {
  try {
    return localStorage.getItem(DECIMAL_SEPARATOR_KEY) === "," ? "," : ".";
  } catch {
    return ".";
  }
}

/** Persist the separator and tell the grid to re-read it. */
export function saveDecimalSeparator(separator: DecimalSeparator): void {
  try {
    localStorage.setItem(DECIMAL_SEPARATOR_KEY, separator);
  } catch {
    // Not kept: the next launch uses the period.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(DECIMAL_SEPARATOR_CHANGED_EVENT));
}
