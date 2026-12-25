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
import { forgetTableVersion, rememberTableVersion, tableDiffFromRecent } from "./table-diff";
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
  // Fast reject (2.0.40 perf): a decimal comma needs a comma. Most cells
  // of a large table are point numbers or blanks, and the full-table
  // scan below runs on every edit — this keeps it off the regexes.
  if (!value.includes(",")) return null;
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

const calculatedNames = (data: TableData) => new Set((data.calculated ?? []).map((v) => v.name));

/** Columns the user typed by hand as categorical or label (sweep 118):
 *  their cells are level identities / IDs, and rewriting "1,5" to "1.5"
 *  merges levels and orphans level-order entries — the label corruption
 *  the column-0 skip exists to prevent, one column over. An AUTO-detected
 *  categorical does not skip: comma text is exactly what auto-detect
 *  reads as categorical, so skipping it would block the convert the
 *  banner exists to offer. */
const manualLabelNames = (data: TableData) =>
  new Set(
    Object.entries(data.variableTypes ?? {})
      .filter(([, info]) => info.manual && info.type !== "continuous")
      .map(([name]) => name),
  );

/** One cell's detection entry, or null: row titles (column 0), calculated
 *  columns (materialized from a formula), and hand-typed categorical/label
 *  columns are never converted. */
function commaCellAt(
  data: TableData,
  calculated: Set<string>,
  manualLabels: Set<string>,
  r: number,
  c: number,
): CommaDecimalCell | null {
  if (c === 0 || calculated.has(data.columns[c]) || manualLabels.has(data.columns[c])) return null;
  const cell = data.rows[r][c] ?? null;
  if (cell === null) return null;
  const converted = decimalCommaToPoint(cell);
  return converted === null ? null : { r, c, value: cell, converted };
}

function scanCommaDecimalCells(data: TableData): CommaDecimalCell[] {
  const calculated = calculatedNames(data);
  const manualLabels = manualLabelNames(data);
  const found: CommaDecimalCell[] = [];
  data.rows.forEach((row, r) => {
    row.forEach((_, c) => {
      const hit = commaCellAt(data, calculated, manualLabels, r, c);
      if (hit) found.push(hit);
    });
  });
  return found;
}

// Per-version detection cache (2.0.40 perf): the grid re-asks on every
// edit, and undo snapshots retain old versions — WeakMap-keyed, and the
// store evicts versions that fall out of the undo window.
const commaCache = new WeakMap<TableData, CommaDecimalCell[]>();

/** Drop a version's cached detection (undo-window eviction). The next
 *  ask rescans; the table itself is untouched. */
export function evictCommaDecimalCache(data: TableData): void {
  commaCache.delete(data);
  forgetTableVersion(data);
}

/** Every data cell of `data` that reads as a decimal-comma number.
 *  Column 0 holds row titles — labels, never converted — and a
 *  calculated column's values are materialized from its formula, and a
 *  hand-typed categorical/label column holds level identities, so all
 *  are skipped.
 *
 *  Incremental (2.0.40 perf): when the previous version's detection is
 *  cached and the diff (table-diff.ts) proves which cells changed, only
 *  those cells are re-examined; the rest of the list carries over. When
 *  an edit touches no detected cell and adds none, the very same list
 *  comes back, so the grid's dismissed-banner signature stays put. */
export function commaDecimalCells(data: TableData): CommaDecimalCell[] {
  let found = commaCache.get(data);
  if (found) {
    rememberTableVersion(data);
    return found;
  }
  const calculated = calculatedNames(data);
  const manualLabels = manualLabelNames(data);
  const diff = tableDiffFromRecent(data, (prev) => {
    if (!commaCache.has(prev)) return false;
    const before = calculatedNames(prev);
    const beforeLabels = manualLabelNames(prev);
    return (
      before.size === calculated.size &&
      [...before].every((name) => calculated.has(name)) &&
      beforeLabels.size === manualLabels.size &&
      [...beforeLabels].every((name) => manualLabels.has(name))
    );
  });
  if (diff) {
    const before = commaCache.get(diff.prev)!;
    const changed = new Set<string>();
    for (const [c, rows] of diff.changedByColumn) for (const r of rows) changed.add(`${r},${c}`);
    const kept = before.filter((cell) => !changed.has(`${cell.r},${cell.c}`));
    const added: CommaDecimalCell[] = [];
    for (const [c, rows] of diff.changedByColumn)
      for (const r of rows) {
        const hit = commaCellAt(data, calculated, manualLabels, r, c);
        if (hit) added.push(hit);
      }
    if (added.length === 0 && kept.length === before.length) {
      found = before;
    } else {
      added.sort((a, b) => a.r - b.r || a.c - b.c);
      found = [];
      let k = 0;
      let a = 0;
      while (k < kept.length || a < added.length) {
        if (
          a >= added.length ||
          (k < kept.length && (kept[k].r < added[a].r || (kept[k].r === added[a].r && kept[k].c < added[a].c)))
        )
          found.push(kept[k++]);
        else found.push(added[a++]);
      }
    }
  } else {
    found = scanCommaDecimalCells(data);
  }
  commaCache.set(data, found);
  rememberTableVersion(data);
  return found;
}

/** Whether any data cell reads as a decimal-comma number — the menu's
 *  question, answered with an early-exit scan instead of building the
 *  whole detection list. A completed empty scan caches as the empty
 *  list; a hit caches nothing partial. */
export function hasCommaDecimalCells(data: TableData): boolean {
  const cached = commaCache.get(data);
  if (cached) return cached.length > 0;
  const calculated = calculatedNames(data);
  const manualLabels = manualLabelNames(data);
  for (let r = 0; r < data.rows.length; r++)
    for (let c = 1; c < data.rows[r].length; c++) if (commaCellAt(data, calculated, manualLabels, r, c)) return true;
  commaCache.set(data, []);
  rememberTableVersion(data);
  return false;
}

// ── Thousands-grouped and alternate-spelling detection (seq 951, seq 969) ─
//
// Pasting from Excel formatted with thousands separators ("10,000",
// "1,234.5") stores text in point mode and silently drops out of every
// analysis — the mirror trap of seq 728's decimal comma, which
// deliberately leaves grouped thousands alone. Detection finds those
// cells so the grid can offer a one-click strip (never auto-converted:
// the banner shows an example and the user clicks). The readings are
// disjoint by construction: a single group plus an exponent
// ("4,096e+007") stays a decimal comma, a leading-zero group ("0,001")
// stays decimal-comma territory, and European decimal commas/dots
// ("1.234,5") never match the comma-grouping reading.
//
// Seq 969 extends the same offer to the other spellings a paste from a
// PDF, a European sheet or a Swiss export carries: grouping by spaces
// (regular, no-break, narrow no-break or thin — "1 234 567",
// "1 234,5") or apostrophes ("1'234", "1’234.5"), and the typographic
// minus U+2212 ("−5.5", "−1 234", "−1,5"). The grouping guard is the
// strict thousands shape — a 1–3 digit head that doesn't start with
// zero, then groups of exactly three — so dates ("2024 01 15",
// "15 01 2024"), phone numbers and two-number text never match. In
// comma-separator mode the comma-grouping reading stays off (a single
// comma is the decimal point there, seq 728) but the alternate
// spellings still read as text, so they are still offered.

const THOUSANDS_MULTI =
  /^(?:[+-]|\u2212)?[1-9]\d{0,2}(?:,\d{3}){2,}(?:\.\d+)?(?:[eE](?:[+-]|\u2212)?\d+)?$/;
const THOUSANDS_SINGLE =
  /^(?:[+-]|\u2212)?[1-9]\d{0,2},\d{3}(?:\.\d+(?:[eE](?:[+-]|\u2212)?\d+)?)?$/;

// Space/apostrophe grouping: one separator kind per number, strict
// three-digit groups, an optional point- or comma-fraction.
const SPACE_GROUPED =
  /^(?:[+-]|\u2212)?[1-9]\d{0,2}(?:[ \u00A0\u202F\u2009]\d{3})+(?:[.,]\d+)?(?:[eE](?:[+-]|\u2212)?\d+)?$/;
const APOSTROPHE_GROUPED =
  /^(?:[+-]|\u2212)?[1-9]\d{0,2}(?:['\u2019]\d{3})+(?:[.,]\d+)?(?:[eE](?:[+-]|\u2212)?\d+)?$/;
// A typographic minus on an otherwise plain number, point or comma
// fraction ("−5.5", "−.5", "−1,5", "−4,096e+007").
const TYPO_MINUS_PLAIN = /^\u2212(?:\d+\.?\d*|\.\d+)(?:[eE](?:[+-]|\u2212)?\d+)?$/;
const TYPO_MINUS_COMMA = /^\u2212(?:\d+,\d+|,\d+)(?:[eE](?:[+-]|\u2212)?\d+)?$/;
const TYPO_MINUS_AMBIGUOUS = /^\u2212\d{1,3},\d{3}$/;
// A typographic minus in the exponent of an otherwise plain number
// ("1.5e−3", "-5e−3"): the leading sign may be ASCII or absent, so the
// two patterns above never see it. The comma-fraction twin
// ("1,234e−3") goes through the decimal-comma reading below.
const TYPO_EXPONENT_PLAIN = /^(?:[+-]|\u2212)?(?:\d+\.?\d*|\.\d+)[eE]\u2212\d+$/;

/** `value` in an alternate spelling (space/apostrophe grouping or a
 *  typographic minus, seq 969) as the plain stored number, or null
 *  when it isn't one. In point mode a bare "−1,234" is left to the
 *  thousands reading, exactly like its ASCII twin; in comma mode the
 *  comma is the decimal point, so it converts to "-1.234" — the
 *  thousands reading is off there and would otherwise leave it text
 *  with no offer at all (sweep 170). */
export function altSpellingToPlain(value: string, separator: DecimalSeparator = "."): string | null {
  // Fast reject: an alternate spelling needs a grouping space or
  // apostrophe or the typographic minus. Ordinary point numbers and
  // blanks — most cells — never reach the regexes.
  if (!/[ \u00A0\u202F\u2009'\u2019\u2212]/.test(value)) return null;
  const t = value.trim();
  let normalized: string;
  if (SPACE_GROUPED.test(t)) {
    normalized = t.replace(/[ \u00A0\u202F\u2009]/g, "");
  } else if (APOSTROPHE_GROUPED.test(t)) {
    normalized = t.replace(/['\u2019]/g, "");
  } else if (TYPO_MINUS_PLAIN.test(t)) {
    normalized = t;
  } else if (TYPO_MINUS_COMMA.test(t) && !(separator === "." && TYPO_MINUS_AMBIGUOUS.test(t))) {
    normalized = t.replace(",", ".");
  } else if (TYPO_EXPONENT_PLAIN.test(t)) {
    normalized = t;
  } else {
    // A typographic minus anywhere else in a decimal-comma number —
    // leading ("−1.234,5", European thousands dots) or in the
    // exponent ("1,234e−3", "1,5e−3") — reads as its ASCII twin does:
    // try the decimal-comma reading on the sign-normalized text. The
    // readings stay disjoint: decimalCommaToPoint refuses the bare
    // thousands shape ("-1,234") that the thousands reading owns in
    // point mode, and grouped thousands ("-1,234,567") outright.
    return decimalCommaToPoint(t.replace(/\u2212/g, "-"));
  }
  // A grouped comma fraction ("1 234,5") becomes the canonical point;
  // a point fraction has no comma left to touch.
  normalized = normalized.replace(",", ".").replace(/\u2212/g, "-");
  return parseCell(normalized) === null ? null : normalized;
}

/** `value` with its grouping stripped / alternate spelling normalized,
 *  or null when it isn't a grouped or alternate-spelling number (see
 *  above for the exclusions). In comma-separator mode only the
 *  alternate spellings convert: comma grouping there is the decimal
 *  point's own territory. */
export function thousandsToPlain(value: string, separator: DecimalSeparator = "."): string | null {
  const alt = altSpellingToPlain(value, separator);
  if (alt !== null) return alt;
  if (separator === "," || !value.includes(",")) return null;
  const t = value.trim();
  if (!THOUSANDS_MULTI.test(t) && !THOUSANDS_SINGLE.test(t)) return null;
  const normalized = t.replace(/,/g, "").replace(/\u2212/g, "-");
  return parseCell(normalized) === null ? null : normalized;
}

/** One stored cell that reads as a thousands-grouped or
 *  alternate-spelling number, and what the one-click convert would
 *  store instead. */
export interface ThousandsGroupedCell {
  r: number;
  c: number;
  value: string;
  converted: string;
}

/** One cell's detection entry, or null — same skips as the decimal-comma
 *  detection (row titles, calculated columns, hand-typed label columns). */
function thousandsCellAt(
  data: TableData,
  calculated: Set<string>,
  manualLabels: Set<string>,
  separator: DecimalSeparator,
  r: number,
  c: number,
): ThousandsGroupedCell | null {
  if (c === 0 || calculated.has(data.columns[c]) || manualLabels.has(data.columns[c])) return null;
  const cell = data.rows[r][c] ?? null;
  if (cell === null) return null;
  const converted = thousandsToPlain(cell, separator);
  return converted === null ? null : { r, c, value: cell, converted };
}

// One cache per separator: the same table version reads differently in
// comma mode (alternate spellings only) than in point mode.
const thousandsCaches: Record<DecimalSeparator, WeakMap<TableData, ThousandsGroupedCell[]>> = {
  ".": new WeakMap(),
  ",": new WeakMap(),
};

/** Every data cell of `data` that reads as a thousands-grouped or
 *  alternate-spelling number under `separator`. Cached per table
 *  version (the grid memoizes per version too). */
export function thousandsGroupedCells(data: TableData, separator: DecimalSeparator = "."): ThousandsGroupedCell[] {
  const cache = thousandsCaches[separator];
  const cached = cache.get(data);
  if (cached) return cached;
  const calculated = calculatedNames(data);
  const manualLabels = manualLabelNames(data);
  const found: ThousandsGroupedCell[] = [];
  data.rows.forEach((row, r) => {
    row.forEach((_, c) => {
      const hit = thousandsCellAt(data, calculated, manualLabels, separator, r, c);
      if (hit) found.push(hit);
    });
  });
  cache.set(data, found);
  return found;
}

/** Whether any data cell reads as a thousands-grouped or
 *  alternate-spelling number under `separator` — the menu's question,
 *  answered with an early-exit scan (a completed empty scan caches as
 *  the empty list; a hit caches nothing partial). */
export function hasThousandsGroupedCells(data: TableData, separator: DecimalSeparator = "."): boolean {
  const cache = thousandsCaches[separator];
  const cached = cache.get(data);
  if (cached) return cached.length > 0;
  const calculated = calculatedNames(data);
  const manualLabels = manualLabelNames(data);
  for (let r = 0; r < data.rows.length; r++)
    for (let c = 1; c < data.rows[r].length; c++)
      if (thousandsCellAt(data, calculated, manualLabels, separator, r, c)) return true;
  cache.set(data, []);
  return false;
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
