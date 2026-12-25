// Microplate map parsing and plate-to-table pivoting (Roadmap D4-2).
//
// Supports 96-well (8×12, A–H) and 384-well (16×24, A–P) layouts. A plate
// map describes what is in each well (role, group name, concentration), and
// `mergePlateWithMap` combines a plate-reader export with that map to emit
// an analysis-ready Titer XY table (e.g. ELISA standard curve / 4PL dose-
// response) or Grouped table with optional mean-Blank subtraction.
//
// Pure module — no DOM, no R, no vendor-proprietary formats.
import type { TableData } from "../store/types";
import { parseCell } from "./numeric";
import { decimalCommaToPoint } from "./decimal-format";
import {
  detectAllPlateGrids,
  type PlateGridBlock,
  plateColumnCount,
} from "./plate-reader";

export type WellRole = "blank" | "standard" | "sample" | "control" | "empty";

export interface WellAssignment {
  /** Well ID, e.g. "A1", "P24". */
  well: string;
  role: WellRole;
  /** Group or compound name (e.g. "Standard", "DrugA", "Control"). */
  group?: string;
  /** Concentration / dose / dilution numeric value when applicable. */
  concentration?: number;
  /** Optional free-text sample label. */
  label?: string;
}

export interface PlateMap {
  /** Plate row letters present in the map (e.g. ["A".."H"] or ["A".."P"]). */
  rowLetters: string[];
  /** Plate column numbers present in the map (1..12 or 1..24). */
  columns: number[];
  /** Well assignments keyed by uppercase well ID ("A1"). */
  wells: Record<string, WellAssignment>;
}

const parseNumericToken = (raw: string): number | null => {
  const t = raw.trim();
  if (!t) return null;
  const plain = parseCell(t);
  if (plain !== null && Number.isFinite(plain)) return plain;
  const comma = decimalCommaToPoint(t);
  if (comma !== null) {
    const n = parseCell(comma);
    if (n !== null && Number.isFinite(n)) return n;
  }
  return null;
};

/** Parse a single plate-map cell token into a WellAssignment:
 *  - "" / "-" / "empty" -> empty
 *  - "blank" / "blk" / "b" -> blank
 *  - "Group:10" / "Std:100" / "DrugA=0.5" -> group + concentration
 *    ("Std" / "Standard" -> role "standard"; "Ctrl" / "Control" / "Vehicle" -> "control")
 *  - "GroupName" -> sample (or control if matching ctrl/control/vehicle) */
function parseMapToken(well: string, raw: string): WellAssignment {
  const t = raw.trim();
  if (!t || t === "-" || /^empty$/i.test(t)) return { well, role: "empty" };
  if (/^(blank|blk)$/i.test(t)) return { well, role: "blank", group: "Blank" };
  const sepMatch = /^([^:=]+)[:=]\s*(.+)$/.exec(t);
  if (sepMatch) {
    const group = sepMatch[1].trim();
    const num = parseNumericToken(sepMatch[2]);
    const role: WellRole = /^(std|standard)/i.test(group)
      ? "standard"
      : /^(ctrl|control|veh|vehicle)/i.test(group)
        ? "control"
        : /^blank|blk/i.test(group)
          ? "blank"
          : "sample";
    if (num !== null) {
      return { well, role, group, concentration: num };
    }
    return { well, role, group, label: sepMatch[2].trim() };
  }
  if (/^(ctrl|control|veh|vehicle)$/i.test(t)) return { well, role: "control", group: t };
  return { well, role: "sample", group: t, label: t };
}

/** Detect the header row of a 2D plate-map grid (consecutive integers 1..N). */
function findMapHeader(rows: string[][]): { headerRow: number; startCol: number; count: number } | null {
  const limit = Math.min(rows.length, 25);
  for (let h = 0; h < limit; h++) {
    const cells = (rows[h] ?? []).map((c) => c.trim());
    let end = cells.length;
    while (end > 0 && cells[end - 1] === "") end--;
    if (end < 4) continue;
    for (const start of [1, 0]) {
      if (end - start < 4) continue;
      if (start === 1 && cells[0] !== "" && parseCell(cells[0]) !== null) continue;
      let ok = true;
      for (let i = start; i < end; i++) {
        if (!/^\d+$/.test(cells[i]) || parseInt(cells[i], 10) !== i - start + 1) {
          ok = false;
          break;
        }
      }
      if (ok) return { headerRow: h, startCol: start, count: end - start };
    }
  }
  return null;
}

/** Parse a 2D plate-map CSV/TSV grid (96-well 8×12, 384-well 16×24, or smaller
 *  subplate) into a structured `PlateMap`. Optionally pass a separate
 *  concentration grid (`concRows`) with the same layout when groups and doses
 *  are stored on two separate sheets. */
export function parsePlateMapGrid(rows: string[][], concRows?: string[][]): PlateMap {
  const header = findMapHeader(rows);
  if (!header) {
    throw new Error("Could not find a plate column header (consecutive integers 1..N) in the plate map.");
  }
  const letterCol = header.startCol === 0 ? 0 : header.startCol - 1;
  const valueStart = letterCol + 1;
  const columns = Array.from({ length: header.count }, (_, i) => i + 1);
  const rowLetters: string[] = [];
  const wells: Record<string, WellAssignment> = {};

  const concHeader = concRows ? findMapHeader(concRows) : null;
  const concValueStart = concHeader ? (concHeader.startCol === 0 ? 0 : concHeader.startCol - 1) + 1 : 0;

  let r = header.headerRow + 1;
  while (r < rows.length) {
    const cells = rows[r] ?? [];
    if (cells.every((c) => c.trim() === "")) break;
    const letter = (cells[letterCol] ?? "").trim().toUpperCase();
    const expected = String.fromCharCode(65 + rowLetters.length);
    if (letter !== expected) break;
    rowLetters.push(letter);
    for (let ci = 0; ci < header.count; ci++) {
      const well = `${letter}${ci + 1}`;
      const assignment = parseMapToken(well, cells[valueStart + ci] ?? "");
      if (concHeader && concRows) {
        const cr = concRows[concHeader.headerRow + rowLetters.length];
        const concVal = parseNumericToken(cr?.[concValueStart + ci] ?? "");
        if (concVal !== null) assignment.concentration = concVal;
      }
      wells[well] = assignment;
    }
    r++;
  }
  if (rowLetters.length < 3) {
    throw new Error("Plate map must contain at least 3 consecutive plate rows (A, B, C, …).");
  }
  return { rowLetters, columns, wells };
}

export interface MergePlateOptions {
  /** Subtract the mean of all numeric Blank wells from non-blank wells (default: true when blanks exist). */
  subtractBlanks?: boolean;
  /** Which detected grid index to read values from (0-based, default: 0). */
  gridIndex?: number;
  /** Optional reference grid index to subtract per well before blank subtraction (e.g. 570 nm from 450 nm). */
  subtractGridIndex?: number;
  /** Output table shape: "xy" (dose-response / standard curve) or "grouped" (default: "xy" when concentrations exist). */
  outputType?: "xy" | "grouped";
}

export interface MergePlateResult {
  tableType: "xy" | "grouped";
  data: TableData;
  blankMean: number | null;
  blankCount: number;
  blankSd: number | null;
  notes: string[];
}

function readWellValues(
  rows: string[][],
  block: PlateGridBlock,
  refBlock?: PlateGridBlock,
): Map<string, number> {
  const out = new Map<string, number>();
  const colCount = plateColumnCount(block);
  for (let li = 0; li < block.rowLetters.length; li++) {
    const letter = block.rowLetters[li];
    const row = rows[block.firstDataRow + li] ?? [];
    const refRow = refBlock ? rows[refBlock.firstDataRow + li] : undefined;
    for (let ci = 0; ci < colCount; ci++) {
      const well = `${letter}${ci + 1}`;
      const v = parseNumericToken(row[block.valueStart + ci] ?? "");
      if (v === null) continue;
      if (refBlock) {
        const rv = parseNumericToken(refRow?.[refBlock.valueStart + ci] ?? "");
        if (rv === null) continue;
        out.set(well, v - rv);
      } else {
        out.set(well, v);
      }
    }
  }
  return out;
}

const fmtNum = (n: number): string => {
  if (Math.abs(n) === 0) return "0";
  return Number(n.toPrecision(12)).toString();
};

/** Merge a microplate reader export (`plateRows`) with a `PlateMap` into an
 *  analysis-ready Titer XY or Grouped `TableData`. */
export function mergePlateWithMap(
  plateRows: string[][],
  map: PlateMap,
  options: MergePlateOptions = {},
): MergePlateResult {
  const grids = detectAllPlateGrids(plateRows);
  if (grids.length === 0) {
    throw new Error("No microplate grid detected in the reader file.");
  }
  const gridIdx = options.gridIndex ?? 0;
  const mainGrid = grids[gridIdx];
  if (!mainGrid) {
    throw new Error(`Grid index ${gridIdx} is out of range (file has ${grids.length} grid(s)).`);
  }
  let refGrid: PlateGridBlock | undefined;
  if (options.subtractGridIndex !== undefined) {
    refGrid = grids[options.subtractGridIndex];
    if (!refGrid) {
      throw new Error(`Reference grid index ${options.subtractGridIndex} is out of range (file has ${grids.length} grid(s)).`);
    }
    if (refGrid === mainGrid) {
      throw new Error("Reference grid must be different from the main read grid.");
    }
  }

  const rawValues = readWellValues(plateRows, mainGrid, refGrid);
  const notes: string[] = [];
  if (refGrid) {
    notes.push(`Subtracted reference grid “${refGrid.label}” from “${mainGrid.label}” per well.`);
  }

  // Blank calculation
  const blankVals: number[] = [];
  for (const [well, assignment] of Object.entries(map.wells)) {
    if (assignment.role === "blank") {
      const v = rawValues.get(well);
      if (v !== undefined) blankVals.push(v);
    }
  }
  const blankCount = blankVals.length;
  const blankMean = blankCount > 0 ? blankVals.reduce((a, b) => a + b, 0) / blankCount : null;
  const blankSd =
    blankCount > 1 && blankMean !== null
      ? Math.sqrt(blankVals.reduce((acc, v) => acc + (v - blankMean) ** 2, 0) / (blankCount - 1))
      : null;

  const doSubtract = options.subtractBlanks ?? blankMean !== null;
  if (doSubtract && blankMean !== null) {
    notes.push(
      `Subtracted mean Blank (${blankMean.toPrecision(4)}, n=${blankCount}${blankSd !== null ? `, SD=${blankSd.toPrecision(3)}` : ""}).`,
    );
  } else if (options.subtractBlanks && blankMean === null) {
    notes.push("Blank subtraction requested, but no numeric Blank wells were found.");
  }

  const corrected = new Map<string, number>();
  for (const [well, v] of rawValues.entries()) {
    corrected.set(well, doSubtract && blankMean !== null ? v - blankMean : v);
  }

  const entries: { group: string; conc: number | null; label: string; value: number }[] = [];
  for (const [well, assignment] of Object.entries(map.wells)) {
    if (assignment.role === "empty" || assignment.role === "blank") continue;
    const v = corrected.get(well);
    if (v === undefined) continue;
    const group = assignment.group ?? (assignment.role === "standard" ? "Standard" : "Sample");
    const conc = assignment.concentration ?? null;
    const label = assignment.label ?? (conc !== null ? fmtNum(conc) : group);
    entries.push({ group, conc, label, value: v });
  }

  const hasConc = entries.some((e) => e.conc !== null);
  const outputType: "xy" | "grouped" = options.outputType ?? (hasConc ? "xy" : "grouped");

  if (outputType === "xy") {
    const withConc = entries.filter((e) => e.conc !== null);
    if (withConc.length === 0) {
      throw new Error("XY output requires numeric concentrations in the plate map.");
    }
    const groupNames = [...new Set(withConc.map((e) => e.group))];
    const concs = [...new Set(withConc.map((e) => e.conc!))].sort((a, b) => a - b);

    // Determine max replicates per (group, conc) across the plate.
    const buckets = new Map<string, number[]>();
    let maxRep = 1;
    for (const e of withConc) {
      const key = `${e.group}\0${e.conc!}`;
      const list = buckets.get(key) ?? [];
      list.push(e.value);
      buckets.set(key, list);
      if (list.length > maxRep) maxRep = list.length;
    }

    const columns: string[] = ["Title", "X"];
    for (const g of groupNames) {
      if (maxRep === 1) columns.push(g);
      else for (let r = 1; r <= maxRep; r++) columns.push(`${g}_${r}`);
    }
    const outRows: (string | null)[][] = concs.map((conc) => {
      const row: (string | null)[] = [null, fmtNum(conc)];
      for (const g of groupNames) {
        const list = buckets.get(`${g}\0${conc}`) ?? [];
        for (let r = 0; r < maxRep; r++) {
          row.push(r < list.length ? fmtNum(list[r]!) : null);
        }
      }
      return row;
    });
    notes.push(
      `Pivoted ${withConc.length} well(s) into an XY table (${concs.length} concentrations × ${groupNames.length} group(s), up to ${maxRep} replicate(s)).`,
    );
    return {
      tableType: "xy",
      data: { columns, rows: outRows },
      blankMean,
      blankCount,
      blankSd,
      notes,
    };
  }

  // Grouped output: row titles = distinct condition/concentration labels
  const groupNames = [...new Set(entries.map((e) => e.group))];
  const rowLabels = [...new Set(entries.map((e) => (e.conc !== null ? fmtNum(e.conc) : e.label)))];
  const buckets = new Map<string, number[]>();
  let maxRep = 1;
  for (const e of entries) {
    const rlabel = e.conc !== null ? fmtNum(e.conc) : e.label;
    const key = `${e.group}\0${rlabel}`;
    const list = buckets.get(key) ?? [];
    list.push(e.value);
    buckets.set(key, list);
    if (list.length > maxRep) maxRep = list.length;
  }
  const columns: string[] = ["Title"];
  for (const g of groupNames) {
    for (let r = 1; r <= maxRep; r++) columns.push(`${g}:Y${r}`);
  }
  const outRows: (string | null)[][] = rowLabels.map((rl) => {
    const row: (string | null)[] = [rl];
    for (const g of groupNames) {
      const list = buckets.get(`${g}\0${rl}`) ?? [];
      for (let r = 0; r < maxRep; r++) {
        row.push(r < list.length ? fmtNum(list[r]!) : null);
      }
    }
    return row;
  });
  notes.push(
    `Pivoted ${entries.length} well(s) into a Grouped table (${rowLabels.length} rows × ${groupNames.length} group(s), up to ${maxRep} replicate(s)).`,
  );
  return {
    tableType: "grouped",
    data: { columns, rows: outRows, groups: groupNames.length, replicates: maxRep },
    blankMean,
    blankCount,
    blankSd,
    notes,
  };
}
