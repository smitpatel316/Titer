// Pure multi-sheet Excel refresh & linked-source diff tracker (Roadmap D4-3b).
//
// Updates ONLY linked table nodes whose backing sheet changed (preserving strict
// `===` reference identity on unchanged and unlinked sibling nodes) and returns
// `previousNodes` for 1-click undo.
import type { ProjectNode, TableData } from "../store/types";
import { parseXlsxSheets } from "./tabular-import";

export interface LinkedSheetBinding {
  nodeId: string;
  sourcePath: string;
  sheetName: string;
}

export interface SheetRefreshDelta {
  nodeId: string;
  sheetName: string;
  status: "updated" | "unchanged" | "missing-sheet" | "empty-sheet";
  changedCells: number;
  rowsBefore: number;
  rowsAfter: number;
  colsBefore: number;
  colsAfter: number;
}

export interface WorkbookRefreshResult {
  nodes: Record<string, ProjectNode>;
  deltas: SheetRefreshDelta[];
  updatedCount: number;
  unchangedCount: number;
  missingCount: number;
  previousNodes: Record<string, ProjectNode>;
}

function countTableDiffs(before: TableData | undefined, after: TableData): number {
  if (!before) return after.rows.length * after.columns.length;
  let diffs = 0;
  // Wide ragged rows count too — they were truncated from the diff (D9).
  let maxCols = Math.max(before.columns.length, after.columns.length);
  for (const r of before.rows) if (r.length > maxCols) maxCols = r.length;
  for (const r of after.rows) if (r.length > maxCols) maxCols = r.length;
  for (let c = 0; c < maxCols; c++) {
    if ((before.columns[c] ?? "") !== (after.columns[c] ?? "")) diffs++;
  }
  const maxRows = Math.max(before.rows.length, after.rows.length);
  for (let r = 0; r < maxRows; r++) {
    const br = before.rows[r] ?? [];
    const ar = after.rows[r] ?? [];
    for (let c = 0; c < maxCols; c++) {
      if ((br[c] ?? null) !== (ar[c] ?? null)) diffs++;
    }
  }
  return diffs;
}

function rowsToTableData(rows: string[][]): TableData {
  if (rows.length === 0) return { columns: [], rows: [] };
  // Sweep 176 D4: emptiness is decided on the RAW rows, before
  // header generation — a formatted-but-blank sheet (styled cells,
  // a dimensioned range) used to gain generated "Column N" headers
  // here, which defeated the empty-sheet guard below and wiped the
  // linked table with headers + nulls.
  if (rows.every((r) => r.every((cell) => cell.trim() === ""))) return { columns: [], rows: [] };
  // Rows wider than the header keep their extra cells under generated
  // headers instead of being truncated (sweep 175 D9).
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const header = Array.from({ length: width }, (_, i) => (rows[0]![i] ?? "").trim() || `Column ${i + 1}`);
  const dataRows = rows
    .slice(1)
    .map((r) => Array.from({ length: width }, (_, i) => ((r[i] ?? "") === "" ? null : r[i]!)));
  return { columns: header, rows: dataRows };
}

/** Refresh linked project tables against parsed incoming workbook sheets without mutating unchanged siblings. */
export function refreshLinkedWorkbookSheets(
  nodes: Record<string, ProjectNode>,
  bindings: readonly LinkedSheetBinding[],
  incomingSheets: Record<string, TableData>,
  opts?: { onlySheets?: readonly string[] },
): WorkbookRefreshResult {
  const onlySet = opts?.onlySheets ? new Set(opts.onlySheets) : null;
  const previousNodes: Record<string, ProjectNode> = { ...nodes };
  const nextNodes: Record<string, ProjectNode> = { ...nodes };
  const deltas: SheetRefreshDelta[] = [];
  let updatedCount = 0;
  let unchangedCount = 0;
  let missingCount = 0;

  // Duplicate bindings for one node were last-wins, silently (D9).
  const boundNodes = new Set<string>();
  for (const b of bindings) {
    if (boundNodes.has(b.nodeId))
      throw new Error(`Duplicate linked-sheet binding for node "${b.nodeId}"; refusing to let the last one win silently.`);
    boundNodes.add(b.nodeId);
  }
  for (const b of bindings) {
    if (onlySet && !onlySet.has(b.sheetName)) continue;
    const node = nodes[b.nodeId];
    if (!node || node.type !== "table") continue;
    const incoming = incomingSheets[b.sheetName];
    const rowsBefore = node.data?.rows.length ?? 0;
    const colsBefore = node.data?.columns.length ?? 0;
    if (!incoming) {
      missingCount++;
      deltas.push({
        nodeId: b.nodeId,
        sheetName: b.sheetName,
        status: "missing-sheet",
        changedCells: 0,
        rowsBefore,
        rowsAfter: rowsBefore,
        colsBefore,
        colsAfter: colsBefore,
      });
      continue;
    }
    // An empty sheet (no columns, or nothing but blanks) must not wipe
    // the linked table (D9).
    const incomingEmpty =
      incoming.columns.length === 0 ||
      // Generated headers over all-blank rows are a formatted empty
      // sheet that slipped past rowsToTableData (sweep 176 D4).
      (incoming.rows.length > 0 &&
        incoming.columns.every((c, i) => c === `Column ${i + 1}`) &&
        incoming.rows.every((r) => r.every((v) => v == null || v.trim() === ""))) ||
      (incoming.rows.length === 0 && incoming.columns.every((c) => c.trim() === "")) ||
      (incoming.rows.length > 0 &&
        incoming.columns.every((c) => c.trim() === "") &&
        incoming.rows.every((r) => r.every((v) => v == null || v === "")));
    if (incomingEmpty) {
      missingCount++;
      deltas.push({
        nodeId: b.nodeId,
        sheetName: b.sheetName,
        status: "empty-sheet",
        changedCells: 0,
        rowsBefore,
        rowsAfter: rowsBefore,
        colsBefore,
        colsAfter: colsBefore,
      });
      continue;
    }
    const changedCells = countTableDiffs(node.data, incoming);
    if (changedCells === 0) {
      unchangedCount++;
      deltas.push({
        nodeId: b.nodeId,
        sheetName: b.sheetName,
        status: "unchanged",
        changedCells: 0,
        rowsBefore,
        rowsAfter: incoming.rows.length,
        colsBefore,
        colsAfter: incoming.columns.length,
      });
      continue;
    }
    updatedCount++;
    nextNodes[b.nodeId] = {
      ...node,
      // Preserve the table's metadata (groups, excluded, formulas,
      // summary…) — replacing with bare {columns, rows} dropped it (D9).
      data: {
        ...node.data,
        columns: incoming.columns.slice(),
        rows: incoming.rows.map((r) => r.slice()),
      },
    };
    deltas.push({
      nodeId: b.nodeId,
      sheetName: b.sheetName,
      status: "updated",
      changedCells,
      rowsBefore,
      rowsAfter: incoming.rows.length,
      colsBefore,
      colsAfter: incoming.columns.length,
    });
  }

  return { nodes: nextNodes, deltas, updatedCount, unchangedCount, missingCount, previousNodes };
}

/** Parse raw .xlsx bytes and refresh linked workbook tables cleanly. */
export async function refreshLinkedXlsxBytes(
  nodes: Record<string, ProjectNode>,
  bindings: readonly LinkedSheetBinding[],
  xlsxBytes: Uint8Array,
  opts?: { onlySheets?: readonly string[] },
): Promise<WorkbookRefreshResult> {
  const parsed = await parseXlsxSheets(xlsxBytes, opts?.onlySheets);
  const incomingSheets: Record<string, TableData> = {};
  for (const sheet of parsed.sheets) {
    if (sheet.name in incomingSheets)
      throw new Error(`Workbook has two sheets named "${sheet.name}"; refusing to let the last one win silently.`);
    incomingSheets[sheet.name] = rowsToTableData(sheet.rows);
  }
  return refreshLinkedWorkbookSheets(nodes, bindings, incomingSheets, opts);
}
