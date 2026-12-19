// Microplate-reader import (plane30 lane D).
//
// A plate reader exports one result grid per read: optional key/value
// header lines (plate type, wavelength, temperature…), a column-number
// header row (1..N), then one row per plate row letter (A, B, C…) holding
// that row's well readings. Imported through the generic delimited
// importer that shape is mangled — the preamble becomes data rows, the
// column numbers become a data row, and the values land under generated
// column letters (A, B, C…) with no well identity (verified against the
// pre-lane importer on a synthetic 96-well export).
//
// This module is the pure engine, parsed rows in and mapped rows out —
// the same shape as flowjo-table.ts, so it stays free of delimiter
// detection and of an import cycle with tabular-import.ts. Detection is
// deliberately strict (consecutive column numbers from 1, consecutive
// row letters from A, numeric-or-blank body, at least 3 plate rows and
// 4 columns): a file that merely resembles a plate grid still imports
// through the generic path with its values intact, and every judgement
// call is reported in `notes`.
//
// The mapping is one row per well (row-major: A1, A2, …, B1, …), the
// well id as the first column — which `rowsToTable` then reads as the
// row titles — and one value column named for the read when the header
// says what it was ("Absorbance (450 nm)") or "Value" otherwise. Blank
// wells import blank. Only the first grid in a file is imported; any
// further grids are counted and named in the notes (one file, one
// table — the same rule the .xlsx reader applies to extra sheets).
//
// Format note: the grid shape above is the public, vendor-neutral
// layout of a microplate result table (96-well 8×12 and kin). The
// fixtures are synthetic and re-derived for this importer; no vendor
// file was copied.
import { parseCell } from "./numeric";
import { decimalCommaToPoint } from "./decimal-format";

export interface PlateMetadata {
  name: string;
  value: string;
}

export interface PlateDetection {
  isPlate: boolean;
  /** 0-based index of the column-number header row, -1 when not a plate grid. */
  headerRow: number;
  /** First index of the first well row (headerRow + 1) when detected, else -1. */
  firstDataRow: number;
  /** One past the last well row. */
  endRow: number;
  /** The column numbers (1..N), in file order. */
  columns: number[];
  /** The plate row letters (A, B, …), in file order. */
  rowLetters: string[];
  /** Header key/value lines above the grid. */
  metadata: PlateMetadata[];
  /** A leading title line above the grid, when there is one. */
  title: string | null;
  /** Further plate grids after the first, counted (not imported). */
  extraGrids: number;
}

const NONE: PlateDetection = {
  isPlate: false,
  headerRow: -1,
  firstDataRow: -1,
  endRow: -1,
  columns: [],
  rowLetters: [],
  metadata: [],
  title: null,
  extraGrids: 0,
};

/** Search bound for the column-number header row: plate exports put a
 *  handful of instrument lines above the grid, never hundreds. */
const MAX_HEADER_SEARCH = 25;
/** Smallest grid this importer claims: a 2-row or 3-column coincidence in
 *  an ordinary table is not a plate, and the generic import reads it
 *  fine. (A 6-well plate is 2×3 — it imports generically, by design.) */
const MIN_PLATE_ROWS = 3;
const MIN_PLATE_COLUMNS = 4;

const NUMERIC_CELL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const isNumericCell = (c: string): boolean => {
  const t = c.trim();
  if (t === "") return false;
  // A plain number `parseCell` accepts, or a decimal-comma number
  // ("1,5" — rowsToTable reads those as decimal points on import).
  return (NUMERIC_CELL.test(t) && parseCell(t) !== null) || decimalCommaToPoint(t) !== null;
};

const cleanName = (name: string): string =>
  name
    .trim()
    .replace(/:$/, "")
    .replace(/\s+/g, " ")
    .slice(0, 100);

/** The preamble lines above the header row: `Key: Value` lines (one
 *  cell, or two cells key/value) become metadata constants, the first
 *  colon-free line becomes the title, anything else (blank lines) is
 *  skipped. A repeated name keeps its last value. */
function extractPreamble(rows: string[][], headerRow: number): { metadata: PlateMetadata[]; title: string | null } {
  const metadata: PlateMetadata[] = [];
  let title: string | null = null;
  for (let i = 0; i < headerRow; i++) {
    const cells = (rows[i] ?? []).filter((c) => c.trim() !== "");
    if (cells.length === 0) continue;
    let name = "";
    let value = "";
    if (cells.length === 1) {
      const m = /^([^:]{1,60}):\s*(.+)$/.exec(cells[0].trim());
      if (!m) {
        if (title === null) title = cells[0].trim().slice(0, 200);
        continue;
      }
      name = m[1];
      value = m[2];
    } else if (cells.length === 2) {
      if (isNumericCell(cells[0])) continue;
      name = cells[0];
      value = cells[1];
    } else {
      continue;
    }
    name = cleanName(name);
    value = value.trim().replace(/\s+/g, " ").slice(0, 500);
    if (name === "" || value === "") continue;
    const at = metadata.findIndex((f) => f.name.toLowerCase() === name.toLowerCase());
    if (at === -1) metadata.push({ name, value });
    else metadata[at] = { name, value };
  }
  return { metadata, title };
}

/** The column-number header shape at `row`: an optional corner cell
 *  (blank or text), then the integers 1..N consecutive (N ≥
 *  MIN_PLATE_COLUMNS), then nothing but blanks. Returns N (the column
 *  count) and the index of the "1" cell, or null. */
function plateHeaderAt(row: string[]): { count: number; start: number } | null {
  const cells = row.map((c) => c.trim());
  let end = cells.length;
  while (end > 0 && cells[end - 1] === "") end--;
  if (end < MIN_PLATE_COLUMNS) return null;
  for (const start of [1, 0]) {
    if (end - start < MIN_PLATE_COLUMNS) continue;
    if (start === 1 && cells[0] !== "" && parseCell(cells[0]) !== null) continue;
    let ok = true;
    for (let i = start; i < end; i++) {
      if (!/^\d+$/.test(cells[i]) || parseInt(cells[i], 10) !== i - start + 1) {
        ok = false;
        break;
      }
    }
    if (ok) return { count: end - start, start };
  }
  return null;
}

const rowLetterAt = (cell: string): string | null => {
  const t = cell.trim().toUpperCase();
  return /^[A-Z]$/.test(t) ? t : null;
};

/** Does these parsed rows hold a microplate result grid? The header row
 *  is the first row (within MAX_HEADER_SEARCH) with the column-number
 *  shape whose following rows carry consecutive plate-row letters from
 *  A with numeric-or-blank readings. */
export function detectPlateGrid(rows: string[][]): PlateDetection {
  const limit = Math.min(rows.length, MAX_HEADER_SEARCH);
  for (let h = 0; h < limit; h++) {
    const header = plateHeaderAt(rows[h] ?? []);
    if (header === null) continue;
    const { count, start } = header;
    // The plate-row letter sits in the corner column: the header's
    // corner cell (index start−1) when the header carried one, else
    // column 0 — and the well readings start right after it either way.
    const letterAt = start === 0 ? 0 : start - 1;
    const valueStart = letterAt + 1;
    const letters: string[] = [];
    let r = h + 1;
    while (r < rows.length) {
      const row = rows[r] ?? [];
      const cells = row.map((c) => c.trim());
      if (cells.every((c) => c === "")) break;
      const expected = String.fromCharCode(65 + letters.length);
      if (rowLetterAt(cells[letterAt] ?? "") !== expected) break;
      const values = cells.slice(valueStart, valueStart + count);
      if (!values.every((c) => c === "" || isNumericCell(c))) break;
      // A following row longer than the grid (extra non-blank cells
      // past the last well) is not a plate row.
      if (cells.slice(valueStart + count).some((c) => c !== "")) break;
      letters.push(expected);
      r++;
    }
    if (letters.length < MIN_PLATE_ROWS) continue;
    // Further grids: later rows with the same header shape + letter run.
    let extraGrids = 0;
    // From r itself: a second grid can follow the first with no blank
    // separator line, and starting past it missed that grid entirely.
    for (let j = r; j < rows.length; j++) {
      const later = plateHeaderAt(rows[j] ?? []);
      if (later === null) continue;
      const letterAt2 = later.start === 0 ? 0 : later.start - 1;
      // A real second plate carries a letter run, not just a header
      // and a row A in a footer fragment (sweep 142).
      let run = 0;
      while (
        run < MIN_PLATE_ROWS &&
        rowLetterAt(((rows[j + 1 + run] ?? [])[letterAt2] ?? "").trim()) ===
          String.fromCharCode(65 + run)
      ) run++;
      if (run >= MIN_PLATE_ROWS) extraGrids++;
    }
    const { metadata, title } = extractPreamble(rows, h);
    return {
      isPlate: true,
      headerRow: h,
      firstDataRow: h + 1,
      endRow: r,
      columns: Array.from({ length: count }, (_, i) => i + 1),
      rowLetters: letters,
      metadata,
      title,
      extraGrids,
    };
  }
  return NONE;
}

/** The value column's name, from the header metadata when it says what
 *  was read: a wavelength/filter names an absorbance column; a result/
 *  endpoint/read-type line names the column outright. Otherwise the
 *  neutral "Value" — guessing "Absorbance" for a fluorescence read
 *  would mislabel the data. */
function plateValueName(metadata: PlateMetadata[]): string {
  // A fluorescence read's excitation/emission wavelength is not an
  // absorbance: only a plain wavelength/filter line names one.
  const fluor = metadata.some((m) => /fluor|luminescen/i.test(`${m.name} ${m.value}`));
  const wavelength = fluor
    ? undefined
    : metadata.find((m) => /wavelength|filter/i.test(m.name) && !/excit|emiss/i.test(m.name));
  if (wavelength) return `Absorbance (${wavelength.value})`;
  const kind = metadata.find((m) => /result|endpoint|read type|assay type|measurement/i.test(m.name));
  if (kind && kind.value.trim() !== "") return kind.value.trim().slice(0, 60);
  return "Value";
}

/** A plate file's rows, mapped to one row per well: the mapped rows
 *  (header first), the header metadata, and the notes. When the file
 *  is not a plate grid the rows come back untouched. */
export function applyPlateToRows(rows: string[][]): {
  rows: string[][];
  metadata: PlateMetadata[];
  notes: string[];
  detection: PlateDetection;
} {
  const detection = detectPlateGrid(rows);
  if (!detection.isPlate) return { rows, metadata: [], notes: [], detection };
  const header = plateHeaderAt(rows[detection.headerRow])!;
  const valueStart = (header.start === 0 ? 0 : header.start - 1) + 1;
  const valueName = plateValueName(detection.metadata);
  const out: string[][] = [["Well", valueName]];
  let blanks = 0;
  for (let li = 0; li < detection.rowLetters.length; li++) {
    const letter = detection.rowLetters[li];
    const row = rows[detection.firstDataRow + li] ?? [];
    for (let ci = 0; ci < detection.columns.length; ci++) {
      const v = (row[valueStart + ci] ?? "").trim();
      if (v === "") blanks++;
      out.push([`${letter}${detection.columns[ci]}`, v]);
    }
  }
  const wells = detection.rowLetters.length * detection.columns.length;
  const first = "A1";
  const last = `${detection.rowLetters[detection.rowLetters.length - 1]}${detection.columns[detection.columns.length - 1]}`;
  const notes: string[] = [
    `Detected a microplate grid (${detection.rowLetters.length} plate rows × ${detection.columns.length} columns, wells ${first}–${last}). Imported one row per well, with the well id as the row title.`,
  ];
  if (blanks > 0) notes.push(`${blanks} of ${wells} wells were blank in the file and imported blank.`);
  const trailing = rows.slice(detection.endRow).filter((r) => r.some((c) => c.trim() !== ""));
  if (trailing.length > 0 && detection.extraGrids === 0)
    notes.push(`Ignored ${trailing.length} line${trailing.length === 1 ? "" : "s"} after the plate grid.`);
  if (detection.extraGrids > 0)
    notes.push(`The file holds ${detection.extraGrids} more plate grid${detection.extraGrids === 1 ? "" : "s"} after the first; only the first was imported — one file makes one table.`);
  if (detection.metadata.length > 0)
    notes.push(`Plate info from the file header: ${detection.metadata.map((m) => `${m.name} ${m.value}`).join("; ")}.`);
  return { rows: out, metadata: detection.metadata, notes, detection };
}
