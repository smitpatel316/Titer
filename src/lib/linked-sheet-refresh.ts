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
  status: "updated" | "unchanged" | "missing-sheet";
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
  const maxCols = Math.max(before.columns.length, after.columns.length);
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
  const header = rows[0]!.map((c) => c.trim());
  const dataRows = rows.slice(1).map((r) => header.map((_, i) => ((r[i] ?? "") === "" ? null : r[i]!)));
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
      data: {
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
    incomingSheets[sheet.name] = rowsToTableData(sheet.rows);
  }
  return refreshLinkedWorkbookSheets(nodes, bindings, incomingSheets, opts);
}
