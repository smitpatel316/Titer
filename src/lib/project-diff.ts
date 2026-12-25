// Async project diff & selective node merge (Roadmap C8-2 Phase 1).
//
// Zero-infrastructure collaboration foundation complementing `project-merge.ts`:
// compare two `.hlx` snapshots at node and cell granularity, let the user
// accept or reject individual nodes, and produce an undo snapshot. Never
// mutates `base` or `incoming`.
import type { ProjectNode } from "../store/types";

export const MAX_CELL_DIFFS_PER_TABLE = 5000;

export interface ProjectDiffInput {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
}

export interface CellDiff {
  row: number;
  col: number;
  columnName: string;
  before: string | null;
  after: string | null;
}

export type NodeDiffKind = "added" | "removed" | "modified" | "unchanged";

export interface NodeDiff {
  id: string;
  kind: NodeDiffKind;
  nodeType: string;
  name: string;
  renamedFrom?: string;
  cellDiffs?: CellDiff[];
  truncatedCells?: number;
  addedColumns?: string[];
  removedColumns?: string[];
  changedKeys?: string[];
  noteChanges?: number;
}

export interface ProjectDiffReport {
  nodes: NodeDiff[];
  summary: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
  };
}

export type SelectiveMergeDecision = Record<string, "accept" | "reject">;

export interface SelectiveMergeResult {
  merged: ProjectDiffInput;
  appliedIds: string[];
  rejectedIds: string[];
  previousSnapshot: ProjectDiffInput;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const stableEq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const IGNORED_META_KEYS = new Set(["id", "type", "name", "data", "floatingNotes"]);

function diffFloatingNotes(beforeNode: ProjectNode, afterNode: ProjectNode): number {
  const bNotes = ((beforeNode as { floatingNotes?: unknown[] }).floatingNotes ?? []) as { id?: string }[];
  const aNotes = ((afterNode as { floatingNotes?: unknown[] }).floatingNotes ?? []) as { id?: string }[];
  const bMap = new Map(bNotes.map((n, i) => [n.id ?? String(i), JSON.stringify(n)]));
  const aMap = new Map(aNotes.map((n, i) => [n.id ?? String(i), JSON.stringify(n)]));
  let changes = 0;
  for (const [k, v] of aMap) {
    if (!bMap.has(k) || bMap.get(k) !== v) changes++;
  }
  for (const k of bMap.keys()) {
    if (!aMap.has(k)) changes++;
  }
  return changes;
}

function diffTableData(
  beforeNode: ProjectNode,
  afterNode: ProjectNode,
): Pick<NodeDiff, "cellDiffs" | "truncatedCells" | "addedColumns" | "removedColumns"> {
  const bCols = beforeNode.data?.columns ?? [];
  const aCols = afterNode.data?.columns ?? [];
  const bSet = new Set(bCols);
  const aSet = new Set(aCols);
  const addedColumns = aCols.filter((c) => !bSet.has(c));
  const removedColumns = bCols.filter((c) => !aSet.has(c));

  const bRows = beforeNode.data?.rows ?? [];
  const aRows = afterNode.data?.rows ?? [];
  const maxRows = Math.max(bRows.length, aRows.length);
  const maxCols = Math.max(bCols.length, aCols.length);

  const cellDiffs: CellDiff[] = [];
  let truncatedCells = 0;
  for (let r = 0; r < maxRows; r++) {
    const br = bRows[r] ?? [];
    const ar = aRows[r] ?? [];
    for (let c = 0; c < maxCols; c++) {
      const bv = br[c] ?? null;
      const av = ar[c] ?? null;
      if (bv !== av) {
        if (cellDiffs.length < MAX_CELL_DIFFS_PER_TABLE) {
          cellDiffs.push({
            row: r,
            col: c,
            columnName: aCols[c] ?? bCols[c] ?? `Col ${c + 1}`,
            before: bv,
            after: av,
          });
        } else {
          truncatedCells++;
        }
      }
    }
  }

  return {
    ...(cellDiffs.length > 0 ? { cellDiffs } : {}),
    ...(truncatedCells > 0 ? { truncatedCells } : {}),
    ...(addedColumns.length > 0 ? { addedColumns } : {}),
    ...(removedColumns.length > 0 ? { removedColumns } : {}),
  };
}

/** Diff two project snapshots deterministically at node and cell granularity. */
export function diffProjects(base: ProjectDiffInput, incoming: ProjectDiffInput): ProjectDiffReport {
  const allIds = Array.from(new Set([...Object.keys(base.nodes), ...Object.keys(incoming.nodes)])).sort();
  const nodes: NodeDiff[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  for (const id of allIds) {
    const b = base.nodes[id];
    const a = incoming.nodes[id];
    if (!b && a) {
      added++;
      nodes.push({ id, kind: "added", nodeType: a.type, name: a.name });
      continue;
    }
    if (b && !a) {
      removed++;
      nodes.push({ id, kind: "removed", nodeType: b.type, name: b.name });
      continue;
    }
    if (!b || !a) continue;

    const renamedFrom = b.name !== a.name ? b.name : undefined;
    const tableDiff =
      b.type === "table" && a.type === "table"
        ? diffTableData(b, a)
        : {};
    const noteChanges = diffFloatingNotes(b, a);

    const bRec = b as unknown as Record<string, unknown>;
    const aRec = a as unknown as Record<string, unknown>;
    const keySet = new Set([...Object.keys(bRec), ...Object.keys(aRec)]);
    const changedKeys: string[] = [];
    for (const k of [...keySet].sort()) {
      if (IGNORED_META_KEYS.has(k)) continue;
      if (!stableEq(bRec[k], aRec[k])) changedKeys.push(k);
    }

    const isMod =
      Boolean(renamedFrom) ||
      Boolean(tableDiff.cellDiffs?.length) ||
      Boolean(tableDiff.truncatedCells) ||
      Boolean(tableDiff.addedColumns?.length) ||
      Boolean(tableDiff.removedColumns?.length) ||
      changedKeys.length > 0 ||
      noteChanges > 0;

    if (isMod) {
      modified++;
      nodes.push({
        id,
        kind: "modified",
        nodeType: a.type,
        name: a.name,
        ...(renamedFrom ? { renamedFrom } : {}),
        ...tableDiff,
        ...(changedKeys.length > 0 ? { changedKeys } : {}),
        ...(noteChanges > 0 ? { noteChanges } : {}),
      });
    } else {
      unchanged++;
      nodes.push({ id, kind: "unchanged", nodeType: a.type, name: a.name });
    }
  }

  return { nodes, summary: { added, removed, modified, unchanged } };
}

function removeFromOrders(state: ProjectDiffInput, id: string): void {
  state.rootOrder = state.rootOrder.filter((x) => x !== id);
  delete state.childOrder[id];
  for (const parentId of Object.keys(state.childOrder)) {
    state.childOrder[parentId] = (state.childOrder[parentId] ?? []).filter((x) => x !== id);
  }
}

function insertIntoOrders(state: ProjectDiffInput, node: ProjectNode): void {
  const parentId = node.parentId ?? null;
  if (parentId && state.nodes[parentId]) {
    const list = state.childOrder[parentId] ?? [];
    if (!list.includes(node.id)) state.childOrder[parentId] = [...list, node.id];
  } else {
    if (!state.rootOrder.includes(node.id)) state.rootOrder = [...state.rootOrder, node.id];
  }
}

/** Selectively apply accepted diff decisions onto a deep copy of `base`. */
export function applySelectiveMerge(
  base: ProjectDiffInput,
  incoming: ProjectDiffInput,
  decisions: SelectiveMergeDecision,
): SelectiveMergeResult {
  const previousSnapshot = clone(base);
  const merged = clone(base);
  const report = diffProjects(base, incoming);
  const appliedIds: string[] = [];
  const rejectedIds: string[] = [];

  for (const diff of report.nodes) {
    if (diff.kind === "unchanged") continue;
    const choice = decisions[diff.id] ?? "reject";
    if (choice !== "accept") {
      rejectedIds.push(diff.id);
      continue;
    }

    appliedIds.push(diff.id);
    if (diff.kind === "added") {
      const node = clone(incoming.nodes[diff.id]!);
      merged.nodes[diff.id] = node;
      insertIntoOrders(merged, node);
    } else if (diff.kind === "removed") {
      delete merged.nodes[diff.id];
      removeFromOrders(merged, diff.id);
    } else if (diff.kind === "modified") {
      const node = clone(incoming.nodes[diff.id]!);
      const oldParent = merged.nodes[diff.id]?.parentId ?? null;
      const newParent = node.parentId ?? null;
      merged.nodes[diff.id] = node;
      if (oldParent !== newParent) {
        removeFromOrders(merged, diff.id);
        insertIntoOrders(merged, node);
      }
    }
  }

  return { merged, appliedIds, rejectedIds, previousSnapshot };
}

/** Format a human-readable Markdown summary of a project diff. */
export function formatProjectDiffMarkdown(report: ProjectDiffReport): string {
  const { added, removed, modified, unchanged } = report.summary;
  const lines = [
    "# Project Diff Summary",
    "",
    `- **Added:** ${added}`,
    `- **Removed:** ${removed}`,
    `- **Modified:** ${modified}`,
    `- **Unchanged:** ${unchanged}`,
  ];
  const changed = report.nodes.filter((n) => n.kind !== "unchanged");
  if (changed.length === 0) {
    lines.push("", "_No differences found._");
    return lines.join("\n");
  }
  lines.push("", "## Changes", "");
  for (const n of changed) {
    const bits: string[] = [];
    if (n.renamedFrom) bits.push(`renamed from "${n.renamedFrom}"`);
    if (n.addedColumns?.length) bits.push(`+${n.addedColumns.length} col(s)`);
    if (n.removedColumns?.length) bits.push(`-${n.removedColumns.length} col(s)`);
    const cellTotal = (n.cellDiffs?.length ?? 0) + (n.truncatedCells ?? 0);
    if (cellTotal > 0) bits.push(`${cellTotal} cell change(s)`);
    if (n.changedKeys?.length) bits.push(`keys: ${n.changedKeys.join(", ")}`);
    if (n.noteChanges) bits.push(`${n.noteChanges} note change(s)`);
    const suffix = bits.length ? ` — ${bits.join("; ")}` : "";
    lines.push(`- **${n.kind.toUpperCase()}** \`${n.nodeType}\` **${n.name}** (\`${n.id}\`)${suffix}`);
  }
  return lines.join("\n");
}
