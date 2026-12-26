// Pure 96/384-Well Plate Layout & Replicate Map Designer (Roadmap D4-13).
import type { TableData } from "../store/types";

export type PlateFormat = 96 | 384;
export type WellRole = "empty" | "blank" | "pos-ctrl" | "neg-ctrl" | "standard" | "sample";

export interface PlateWell {
  id: string;
  row: number;
  col: number;
  rowLabel: string;
  role: WellRole;
  label: string;
  concentration: number | null;
  replicate: number | null;
  isEdge: boolean;
  excluded: boolean;
}

export interface PlateLayout {
  format: PlateFormat;
  rows: number;
  cols: number;
  excludeEdgeWells: boolean;
  wells: PlateWell[];
}

export function plateDimensions(format: PlateFormat): { rows: number; cols: number } {
  return format === 384 ? { rows: 16, cols: 24 } : { rows: 8, cols: 12 };
}

export function rowLetter(rowIdx: number): string {
  return String.fromCharCode(65 + rowIdx);
}

export function createPlateLayout(
  format: PlateFormat,
  excludeEdgeWells = false,
): PlateLayout {
  const { rows, cols } = plateDimensions(format);
  const wells: PlateWell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isEdge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      const rl = rowLetter(r);
      wells.push({
        id: `${rl}${c + 1}`,
        row: r,
        col: c,
        rowLabel: rl,
        role: "empty",
        label: "",
        concentration: null,
        replicate: null,
        isEdge,
        excluded: excludeEdgeWells && isEdge,
      });
    }
  }
  return { format, rows, cols, excludeEdgeWells, wells };
}

export function toggleEdgeExclusion(layout: PlateLayout, exclude: boolean): PlateLayout {
  return {
    ...layout,
    excludeEdgeWells: exclude,
    wells: layout.wells.map((w) => {
      if (exclude && w.isEdge) {
        // Excluding an edge well clears its assignment: an excluded standard
        // must not keep its role/concentration in summaries or exports.
        return {
          ...w,
          excluded: true,
          role: "empty" as WellRole,
          label: "",
          concentration: null,
          replicate: null,
        };
      }
      return { ...w, excluded: exclude && w.isEdge };
    }),
  };
}

export function assignWellRole(
  layout: PlateLayout,
  wellIds: readonly string[],
  role: WellRole,
  label = "",
): PlateLayout {
  const target = new Set(wellIds);
  return {
    ...layout,
    wells: layout.wells.map((w) =>
      target.has(w.id)
        ? {
            ...w,
            role,
            label: label || (role === "empty" ? "" : role),
            // A role change clears the previous assignment's concentration /
            // replicate (e.g. standard -> blank must not export the standard
            // concentration); re-assigning the same role keeps them.
            concentration: role === w.role ? w.concentration : null,
            replicate: role === w.role ? w.replicate : null,
          }
        : w,
    ),
  };
}

export function fillSerialDilutionStandards(
  layout: PlateLayout,
  opts: {
    startRow: number;
    startCol: number;
    direction: "row" | "col";
    topConc: number;
    foldDilution: number;
    steps: number;
    replicates: number;
    labelPrefix?: string;
  },
): PlateLayout | { error: string } {
  if (!(opts.topConc > 0) || !Number.isFinite(opts.topConc)) {
    return { error: "Top concentration must be a positive number." };
  }
  if (!(opts.foldDilution > 1) || !Number.isFinite(opts.foldDilution)) {
    return { error: "Fold dilution must be greater than 1." };
  }
  if (
    !Number.isInteger(opts.steps) ||
    !Number.isInteger(opts.replicates) ||
    !Number.isInteger(opts.startRow) ||
    !Number.isInteger(opts.startCol)
  ) {
    return {
      error: "Steps, replicates, startRow, and startCol must all be integers.",
    };
  }
  if (opts.steps < 1 || opts.replicates < 1) {
    return { error: "Steps and replicates must both be at least 1." };
  }
  if (opts.direction !== "row" && opts.direction !== "col") {
    return { error: 'Direction must be "row" or "col".' };
  }

  const updates = new Map<string, Partial<PlateWell>>();
  const prefix = opts.labelPrefix ?? "Std";
  for (let s = 0; s < opts.steps; s++) {
    const conc = opts.topConc / opts.foldDilution ** s;
    for (let rep = 0; rep < opts.replicates; rep++) {
      const r = opts.direction === "row" ? opts.startRow + rep : opts.startRow + s;
      const c = opts.direction === "row" ? opts.startCol + s : opts.startCol + rep;
      if (r < 0 || r >= layout.rows || c < 0 || c >= layout.cols) {
        return { error: `Serial dilution exceeds plate bounds at row ${r + 1}, col ${c + 1}.` };
      }
      const id = `${rowLetter(r)}${c + 1}`;
      if (layout.wells.find((w) => w.id === id)?.excluded) {
        return {
          error: `Serial dilution targets excluded well ${id}; un-exclude edge wells or choose a different start position.`,
        };
      }
      updates.set(id, {
        role: "standard",
        label: `${prefix}${s + 1}`,
        concentration: conc,
        replicate: rep + 1,
      });
    }
  }

  return {
    ...layout,
    wells: layout.wells.map((w) => (updates.has(w.id) ? { ...w, ...updates.get(w.id) } : w)),
  };
}

export function summarizePlateLayout(layout: PlateLayout): Record<WellRole | "excluded", number> {
  const counts: Record<WellRole | "excluded", number> = {
    empty: 0,
    blank: 0,
    "pos-ctrl": 0,
    "neg-ctrl": 0,
    standard: 0,
    sample: 0,
    excluded: 0,
  };
  for (const w of layout.wells) {
    // Partition: an excluded well counts only as excluded, not also under
    // its (stale) role, so the counts sum to the number of wells.
    if (w.excluded) counts.excluded++;
    else counts[w.role]++;
  }
  return counts;
}

export function plateLayoutToTableData(layout: PlateLayout): TableData {
  return {
    columns: ["Well", "Row", "Col", "Role", "Label", "Concentration", "Replicate", "Excluded"],
    rows: layout.wells.map((w) => [
      w.id,
      w.rowLabel,
      String(w.col + 1),
      w.role,
      w.label,
      w.concentration !== null ? w.concentration.toPrecision(4) : "",
      w.replicate !== null ? String(w.replicate) : "",
      w.excluded ? "true" : "false",
    ]),
  };
}
