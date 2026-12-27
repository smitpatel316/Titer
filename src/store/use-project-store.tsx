import { createTableOperation } from "../services/tables";
import { withoutImportOperationId } from "../lib/release-source";
import { workflowContext, operationContext } from "../services/context";
import { infoSheetsOf } from "../lib/info-sheets";
import { uniqueName } from "../lib/clone-utils";
// The project in a window: its tables, analyses, graphs and figures (`nodes`), their order in the
// sidebar, the item shown, and project-wide Undo (the content before each change). A pure
// reducer (`reducer`, driven directly by the tests) and three contexts, so a part redraws only
// with what it reads: the whole project, its actions (which never change), or the outline.
import * as React from "react";

import {
  DEFAULT_GRAPH_OPTIONS,
  NODE_NAMES,
  type ArrangeOp,
  type DrawingGuides,
  type DrawingObject,
  type FloatingNote,
  type InfoSheetData,
  type NodeType,
  type ProjectNode,
  type ProjectScript,
  type SavedLayout,
  type TableFolder,
  type SheetHighlight,
  type TableData,
  type Summary,
  type TableType,
  type GraphType,
  type GraphOptions,
  type PointStyle,
  type TagColor,
  type Transform,
} from "./types";
import {
  adjacentProjectTab,
  createTabsMachine,
  newTabId,
  tabInfos,
  tabTitle,
  type ProjectTabInfo,
  type TabsAction,
  type TabsState,
} from "./project-tabs";
import { TRANSFORM_NAMES, transformTable } from "../lib/transform";
import {
  alignObjects,
  clampPlacementPatch,
  distributeObjects,
  lockPatches,
  normalizeCrop,
  normalizeGuides,
  storedRotation,
  type AlignEdge,
} from "../lib/layout-objects";
import { recomputeCalculated } from "../lib/calcvars";
import { resolveCellFormulas } from "../lib/formula-engine";
import { evictVariableTypeCaches, refreshLevelOrder, refreshVariableTypes } from "../lib/variable-types";
import { evictTableDataset } from "../lib/dataset";
import { evictCommaDecimalCache } from "../lib/decimal-format";
import { remapQualifiedOptions, restoreForeignPoints } from "../lib/multi-table";
import { MAX_INFO_SHEETS, newInfoSheetData } from "../lib/info-sheets";
import { loadAutoCreateInfo, loadAutocompleteTitles } from "../lib/preferences";
import { observeTelemetryDispatch } from "../lib/telemetry-usage";
import type { AnalysisParams, AnalysisPickerValue, AnalysisResult, AnalysisType } from "../stats/types";
import { resolveAnalysis, type PluginAnalysisResult, type PluginParamValues } from "../plugins";
import { setOpenProjectIdProvider } from "../plugins/open-project";
import { TABLES } from "../views/tables";
import type { TableDataFormat } from "../views/tables/table-data-export";
import { convertColumnToNested, convertNestedImportToNested, type ConvertToNestedSpec } from "../views/tables/table-data";
import { GRAPHS, GRAPH_OPTIONS_BY_TABLE, graphGlyph, newGraphOptions, type GraphGlyph } from "../views/graphs";
import { GRAPH_ANALYSIS_ID_KEYS, type TemplateKind } from "../lib/template";
import { analysisTitle, evictAnalysisResults } from "../stats";
import { growPoints, stylePoints } from "../views/graphs/selection";

import { followTable, type TableMove } from "./references";
import { pushHistory } from "../lib/sheet-navigation";
import { repointCandidates } from "../lib/repoint-analysis";
import { dependentAnalyses } from "../lib/dataset-manager";
import { applyWand as planWand, type WandReport } from "../lib/wand";
import { planBatchAnalysis, type BatchReport } from "../lib/batch-analysis";
import { createProductionWorkflowHost, type WorkflowHostDeps } from "./workflow-host";
import { runWorkflow as runWorkflowEngine, type Workflow, type WorkflowRunReport } from "../workflows";
import type { CellBackgroundColor } from "../lib/cell-colors";
import { galleryBatchDuplicate } from "../lib/gallery";
import { cloneGraphPlan, type CloneOptions, type ClonePlan } from "../lib/clone-graph";
import { propagateUnifyStyle, unifyGraphsPlan } from "../lib/graph-unify";
import { createSampleNode, readFlowSample, type FlowCompensationRef, type FlowGatingRef, type FlowSampleRef, type FlowTransformRef } from "../flow/sample";
import { defaultFlowParams } from "../flow/gate-draw";
import { createSummaryTableNode } from "../flow/summary";
import { DEFAULT_FIGURE_DPI, DEFAULT_FIGURE_SIZE, DEFAULT_LABEL_STYLE, newFigurePanels } from "../lib/figure";
import { normalizePath, rebaseLinkedImageNodes } from "../lib/linked-image";
import { clearRegenPlans } from "../lib/prism-graph-regen";
import { clearLoadWarnings } from "../lib/load-warnings";
import { applyBuiltInLayout, applyLayoutStyle, builtinLayoutById, captureLayoutStyle, newLayoutId, uniqueLayoutName } from "../lib/saved-layouts";
import { newFolderId, uniqueFolderName } from "../lib/table-folders";
import type { FigureGrid, FigureLabelStyle, FigurePanel, FigureSize, Resolution, SharedLegend, TextStyle } from "./types";

export type { ProjectNode } from "./types";

/** What the universal selector is currently choosing. */
/** The Preferences dialog's sections (seq 225). */
export type PreferenceSection = "general" | "data-entry" | "appearance" | "graphs" | "files" | "ai" | "flow" | "feedback" | "privacy" | "print";

type Selector =
  | { kind: "new-table" }
  | { kind: "new-analysis"; tableId: string; forGraph?: ForGraph }
  | { kind: "analysis-params"; tableId: string; testType: AnalysisPickerValue; forGraph?: ForGraph }
  | { kind: "edit-analysis-params"; nodeId: string }
  | { kind: "re-analysis"; tableId: string; testType: AnalysisPickerValue; forGraph?: ForGraph }
  | { kind: "new-graph"; tableId: string }
  | { kind: "wand"; tableId: string }
  | { kind: "batch-analyze"; tableId: string }
  | { kind: "clone-graph"; graphId: string }
  // Saved layouts (seq 634): the layout manager for one graph — list the
  // project's saved layouts, apply one, save this graph's style as one,
  // rename / re-capture / delete. Opened from the graph's menu and from
  // the graph view's Layouts button.
  | { kind: "saved-layouts"; graphId: string }
  | { kind: "simulate-data"; tableId: string }
  | { kind: "convert-to-nested"; tableId: string }
  /** Convert an imported Prism nested table back (seq 305): the Column
   *  table's "Group_1" subcolumns regroup into their groups. */
  | { kind: "convert-nested-import"; tableId: string }
  // Sample size & power (seq 207): a guided calculator with no table and
  // no project — the selector carries no table id by design.
  | { kind: "sample-size-power" }
  // Guided statistical test advisor ("Which test should I run?").
  | { kind: "test-advisor"; tableId?: string }
  | { kind: "go-to-sheet" }
  // Seq 240 remainder (O4): the sheets linked to the active one, picked
  // from the Linked Sheets button (View ▸ Go to Linked Sheet cycles them).
  | { kind: "go-to-linked" }
  | { kind: "script" }
  | { kind: "converter" }
  | { kind: "save-prompt" }
  | { kind: "rename-project" }
  | { kind: "save-template"; templateKind: TemplateKind }
  | { kind: "conflict" }
  | { kind: "remote-picker" }
  | { kind: "cloud-settings" }
  | { kind: "ai-connections" }
  // Marketplace (M2, seq 434): the in-app plugin store.
  | { kind: "marketplace" }
  // Plugin panel (LabForge integration, diff (5)): an enabled plugin's
  // Isolation frame, opened from the marketplace's "Open" button.
  | { kind: "plugin-panel"; pluginId: string }
  | { kind: "preferences"; section?: PreferenceSection }
  | { kind: "export-all-graphs" }
  // Bulk table-data export (seq 946): every table at once, opened from
  // File ▸ Export All Table Data.
  | { kind: "export-all-data" }
  // Table-data export (seq 164 remainder): the Export dialog for one
  // table, opened from File ▸ Export Table Data with the format the
  // menu item chose.
  | { kind: "export-table-data"; tableId: string; format: TableDataFormat }
  // Compare with Project File (sweep 173 B1): diff against another
  // .hlx and selectively merge, opened from the File menu.
  | { kind: "project-diff" }
  // Plate-map microplate import (D4-2b): reader grid + plate map paste-in.
  | { kind: "plate-import" }
  // Export print preflight (G3-1): inspect a PDF/EPS/TIFF before submission.
  | { kind: "export-preflight" }
  // Scientific Workbench & Calculators hub (sweep 176 C1): the searchable
  // catalog of lab calculators/panels — no table needed, like
  // sample-size-power, so it opens from a blank window too.
  | { kind: "lab-workbench" }
  // App-state dialogs (2.30.0): fed live project state by the shell
  // (app-state-dialogs.tsx), not hub calculator data.
  | { kind: "r-script-export" }
  | { kind: "ro-crate" }
  | { kind: "redacted-diag" }
  | { kind: "office-relink" };

/** An analysis made for a graph's stars: of the data sets it shows (its wizard's data set
 *  questions answered with them), then chosen for it, the graph staying in front. */
export interface ForGraph {
  id: string;
  sets: string[];
}

/** The project's content: what a file holds, and what Undo brings back. */
interface Content {
  nodes: Record<string, ProjectNode>;
  /** The tables and figures, in sidebar order. */
  rootOrder: string[];
  /** Each table's analyses and graphs, in sidebar order. */
  childOrder: Record<string, string[]>;
  /** The script-set project name (v2 item 6). */
  projectName?: string;
  /** The project's saved Prism scripts (seq 228). */
  scripts?: ProjectScript[];
  /** The project's saved layouts (seq 459): named style presets — colours,
   *  fonts, axis labels, legend position, symbol/line styles — saved from a
   *  graph and applied to any graph in this project. Per-project, never
   *  global; they travel with the file. */
  savedLayouts?: SavedLayout[];
  /** The project's table folders (seq 954): named, colored sidebar
   *  groups; a table names its folder with `folderId`. */
  tableFolders?: TableFolder[];
}

export interface ProjectState extends Content {
  activeNodeId: string | null;
  /** The sheets visited, oldest first (seq 240): Previous Sheet walks
   *  back through it. Navigation state, not content — undo never
   *  restores it, and it is never saved. */
  recentNodeIds: string[];
  /** Unknown keys from a newer/hand-edited file's envelopes (FF-F12), carried through save. */
  fileUnknowns?: Record<string, unknown>;
  projectUnknowns?: Record<string, unknown>;
  selector: Selector | null;
  /** Path of the `.hlx` file this project was opened from / last saved to. */
  filePath: string | null;
  /** True if there are changes since the last save. Drives the close-button dot. */
  isDirty: boolean;
  /** The content as last saved (or as loaded / as a fresh project
   *  started), by reference identity (seq 968): undo/redo snapshots
   *  share the immutable field references, so landing exactly on this
   *  content clears `isDirty` and any divergence re-dirties. Null when
   *  no saved state is known — a load that arrived edited, or a save
   *  an edit raced (the written content is then no longer at hand) —
   *  and undo then stays dirty, as before. Not content itself: never
   *  saved, never in an undo snapshot. */
  savedContent?: Content | null;
  /** Monotonic content-revision counter, bumped on every mutating action. A save
   *  snapshots it before writing and only clears `isDirty` if it hasn't changed
   *  by the time the (async) write resolves — so an edit made mid-save is never
   *  silently marked "saved". */
  revision: number;
  /** The last opening's failure, if this window's file failed to load —
   *  the same message the GUI shows. Cleared by the next successful load,
   *  so the MCP server can tell a failed open from a slow one. Not content:
   *  never undoable, never dirtying, never saved. */
  openError: string | null;
  /** Sweep 159: folders unfolded only to reveal the active sheet.
   *  Display state, deliberately outside Content: never saved, never
   *  in an undo snapshot, so a later save/undo baseline cannot persist
   *  the unfold. The outline shows these folders open while their
   *  persisted `collapsed` stays true; a manual fold/unfold clears
   *  the id and writes the persisted value. */
  transientUnfoldedFolderIds?: string[];
  /** Why undo history is shorter than the edits made (L8): set when the
   *  reducer's memory budgets (MAX_UNDO, retained cells, retained bytes)
   *  drop steps, so the shortening is said — in the status bar and the MCP
   *  snapshot — instead of silently changing how far Undo reaches. Sticky
   *  until the next load; not content, never saved. */
  undoNotice?: string | null;
  /** Undo and Redo: the content before each change (newest last), and after each undo,
   *  each with the change's name for the Edit menu ("Undo Paste"). */
  past: Step[];
  future: Step[];
  /** The last change, so quick edits to the same graph (typing a title) undo together. */
  lastChange: { key: string; at: number } | null;
}

export type Step = { label: string; content: Content };

/** A state's content fields as one identity (seq 968). The optional
 *  keys are present even when unset, matching the undo snapshots, so
 *  a change that added scripts/layouts/folders can't compare equal
 *  to a saved state that lacked them. */
function contentOf(state: Content): Content {
  return {
    nodes: state.nodes,
    rootOrder: state.rootOrder,
    childOrder: state.childOrder,
    projectName: state.projectName,
    scripts: state.scripts,
    savedLayouts: state.savedLayouts,
    tableFolders: state.tableFolders,
  };
}

/** Whether `content` is exactly the saved content, field by field.
 *  Identity, not deep equality: snapshots share references with the
 *  state they were taken from, so only a true return to the saved
 *  state matches — retyping the same values by hand stays dirty. */
function isSavedContent(content: Content, saved: Content | null | undefined): boolean {
  return (
    saved != null &&
    content.nodes === saved.nodes &&
    content.rootOrder === saved.rootOrder &&
    content.childOrder === saved.childOrder &&
    content.projectName === saved.projectName &&
    content.scripts === saved.scripts &&
    content.savedLayouts === saved.savedLayouts &&
    content.tableFolders === saved.tableFolders
  );
}

/** Undo depth: at most this many steps, and (below) at most a bounded
 *  amount of retained table data — whichever bites first. */
export const MAX_UNDO = 100;
/** Retained-history budget (2.0.40 perf), in table cells: the distinct
 *  table versions held only by the undo/redo stacks (not the current
 *  content) may total at most this many rows×columns. Ordinary tables
 *  never reach it (100 steps bind first); a 500k-row table keeps about
 *  twenty steps instead of pinning a hundred full versions. The oldest
 *  steps drop first, the newest step never drops, and within the
 *  cap Undo/Redo behave exactly as before — dropping a step only
 *  shortens how far back Undo reaches, it never alters a kept step. */
export const UNDO_RETAINED_CELLS_MAX = 32_000_000;
/** How many newest steps on each stack keep their derived readings
 *  (parsed datasets, comma detection, type readings) cached. Older
 *  versions' readings are evicted (2.0.40 perf) — the versions stay in
 *  history and re-read on demand, so the redo chain is unaffected;
 *  this only stops 100 analysed versions of a large table from pinning
 *  hundreds of MB of parsed arrays through the WeakMap caches. */
export const UNDO_CACHED_STEPS = 3;
/** Retained-history budget in estimated bytes (L8): the cells budget
 *  above cannot tell a one-cell edit (shares every row array, retains
 *  only a new outer rows array) from a wholesale rewrite (every row
 *  array and string fresh) — at 500k rows the same 21 steps the cells
 *  cap allows retained ~90 MB in the first case and ~1.4 GB in the
 *  second, past process death under a heap cap. This budget counts
 *  what history actually retains: each distinct retained version's
 *  outer rows array, plus the row arrays no newer version holds
 *  (successor-diffed positionally, memoized per version pair), plus
 *  excluded-mark arrays / cell-background records only history holds.
 *  128 MiB of estimated retained data (the estimate runs ~20% over actual row
 *  bytes, and cached datasets for the newest few steps sit beside it)
 *  keeps one to two wholesale 500k-row versions — survivable beside
 *  the live table — while ordinary edits never reach it. */
export const UNDO_RETAINED_BYTES_MAX = 128 * 1024 * 1024;
// Changes to one graph closer together than this undo as one.
const MERGE_MS = 1000;

/** Every table version a content holds: table data plus frozen-graph
 *  snapshots, which read through the same dataset cache. Memoized on
 *  the nodes record, which most undo steps share. */
const versionsByNodes = new WeakMap<Record<string, ProjectNode>, TableData[]>();
function tableVersionsOf(content: Content): TableData[] {
  let out = versionsByNodes.get(content.nodes);
  if (!out) {
    out = [];
    for (const node of Object.values(content.nodes)) {
      if (node.data) out.push(node.data);
      if (node.frozenData) out.push(node.frozenData);
      if (node.frozenDataByTable) out.push(...Object.values(node.frozenDataByTable));
      if (node.frozenDataByGraph) out.push(...Object.values(node.frozenDataByGraph));
    }
    versionsByNodes.set(content.nodes, out);
  }
  return out;
}

const cellsOfVersion = (data: TableData) => data.rows.length * data.columns.length;

/** `past` trimmed to the retained-cells budget: oldest steps drop
 *  while the distinct versions held only by `past` + `future` (never
 *  counting versions still in `current`, which are live anyway) exceed
 *  `budget`. The newest past step never drops — dropping it while
 *  older steps stay would make Undo jump over the most recent edit —
 *  so at least that one step always stays. Pure; the reducer applies
 *  it on every undoable change. */
export function trimUndoPast(
  past: Step[],
  future: Step[],
  current: Content,
  budget: number = UNDO_RETAINED_CELLS_MAX,
): Step[] {
  if (past.length <= 1) return past;
  const live = new Set(tableVersionsOf(current));
  // How many stack steps hold each version, so dropping a step only
  // frees the versions no other step (or the current content) holds.
  const holders = new Map<TableData, number>();
  for (const step of [...past, ...future])
    for (const data of new Set(tableVersionsOf(step.content)))
      holders.set(data, (holders.get(data) ?? 0) + 1);
  let retained = 0;
  for (const data of holders.keys()) if (!live.has(data)) retained += cellsOfVersion(data);
  if (retained <= budget) return past;
  const drop = (step: Step) => {
    for (const data of new Set(tableVersionsOf(step.content))) {
      const left = (holders.get(data) ?? 1) - 1;
      holders.set(data, left);
      if (left === 0 && !live.has(data)) retained -= cellsOfVersion(data);
    }
  };
  // Drop the oldest steps that actually free retained versions; a step
  // whose tables are all live or shared with other steps costs almost
  // nothing to keep, so it stays while dropping freeing steps can meet
  // the budget. The newest step is never dropped here: kept live/shared
  // steps do not count against the "at least one stays" slot, so
  // without this guard the newest step could be the one dropped while
  // older steps stay, and Undo would jump over the most recent edit.
  const kept: Step[] = [];
  let remaining = past.length;
  for (let i = 0; i < past.length; i++) {
    const step = past[i];
    if (retained <= budget || remaining <= 1 || i === past.length - 1) {
      kept.push(step);
      continue;
    }
    const versions = [...new Set(tableVersionsOf(step.content))];
    const frees = versions.some((data) => holders.get(data) === 1 && !live.has(data));
    if (!frees) {
      kept.push(step);
      continue;
    }
    remaining--;
    drop(step);
  }
  if (retained <= budget || kept.length <= 1) return kept;
  // Still over budget: every kept non-newest step is live/shared and
  // freed nothing above, so drop them oldest-first until the budget
  // is met or only the newest step (always kept's last) remains.
  // Dropping a shared step frees its versions only once the last
  // holder goes, which `drop` accounts for.
  const trimmed: Step[] = [];
  for (let i = 0; i < kept.length; i++) {
    if (retained <= budget || i === kept.length - 1) {
      trimmed.push(kept[i]);
      continue;
    }
    drop(kept[i]);
  }
  return trimmed;
}

// ── Retained-bytes budget (L8) ──────────────────────────────────────────
// Row arrays are immutable and edits keep untouched rows by reference
// at the same index (writeBlock), so the rows only history retains are
// exactly the rows whose array identity differs from the next newer
// version of the same table slot, chained up to the live version (or
// the end of the redo chain). Per-pair diffs and per-row costs are
// memoized in WeakMaps — a typing burst diffs each new pair once, and
// undo/redo revisits hit the cache.

const rowBytesCache = new WeakMap<readonly unknown[], number>();
function rowBytes(row: readonly unknown[]): number {
  let out = rowBytesCache.get(row);
  if (out !== undefined) return out;
  out = 40 + row.length * 8;
  for (const cell of row) {
    if (typeof cell === "string") out += 24 + cell.length * 2;
    else if (cell != null) out += 16;
  }
  rowBytesCache.set(row, out);
  return out;
}

const fullRowsBytesCache = new WeakMap<TableData, number>();
function fullRowsBytes(data: TableData): number {
  let out = fullRowsBytesCache.get(data);
  if (out === undefined) {
    out = 0;
    for (const row of data.rows) out += rowBytes(row);
    fullRowsBytesCache.set(data, out);
  }
  return out;
}

const diffRowsBytesCache = new WeakMap<TableData, WeakMap<TableData, number>>();
/** Bytes of `from`'s row arrays that `to` does not hold at the same index
 *  (every row when there is no successor). */
function diffRowsBytes(from: TableData, to: TableData | null): number {
  if (to === null) return fullRowsBytes(from);
  let byTo = diffRowsBytesCache.get(from);
  if (!byTo) diffRowsBytesCache.set(from, (byTo = new WeakMap()));
  let out = byTo.get(to);
  if (out !== undefined) return out;
  out = 0;
  for (let r = 0; r < from.rows.length; r++)
    if (from.rows[r] !== to.rows[r]) out += rowBytes(from.rows[r]);
  byTo.set(to, out);
  return out;
}

/** Slot → version for one content: a node's data and each frozen
 *  snapshot, keyed so a slot's versions chain across steps. Memoized
 *  on the nodes record, like `tableVersionsOf`. */
const slotsByNodes = new WeakMap<Record<string, ProjectNode>, Map<string, TableData>>();
function slotVersionsOf(content: Content): Map<string, TableData> {
  let out = slotsByNodes.get(content.nodes);
  if (!out) {
    out = new Map();
    for (const node of Object.values(content.nodes)) {
      if (node.data) out.set(`${node.id}\0data`, node.data);
      if (node.frozenData) out.set(`${node.id}\0frozenData`, node.frozenData);
      if (node.frozenDataByTable) for (const [k, v] of Object.entries(node.frozenDataByTable)) out.set(`${node.id}\0frozenDataByTable\0${k}`, v);
      if (node.frozenDataByGraph) for (const [k, v] of Object.entries(node.frozenDataByGraph)) out.set(`${node.id}\0frozenDataByGraph\0${k}`, v);
    }
    slotsByNodes.set(content.nodes, out);
  }
  return out;
}

const backgroundEntriesCache = new WeakMap<Record<string, unknown>, number>();
function backgroundEntries(record: Record<string, unknown>): number {
  let out = backgroundEntriesCache.get(record);
  if (out === undefined) backgroundEntriesCache.set(record, (out = Object.keys(record).length));
  return out;
}

/** Estimated bytes held only by the undo/redo stacks (L8): each distinct
 *  retained version's outer rows array (rows × 8) plus its rows no newer
 *  version of the slot holds, plus each distinct `excluded` array /
 *  `cellBackgrounds` record only history holds (sweep 128: an
 *  exclude-only edit shares every row, so without this a 4M-mark version
 *  charged ~rows×8 while pinning ~200 MB of `"row,col"` strings; each
 *  mark charges ~40 B — array slot + key string — and each background
 *  entry ~56 B — key string + record entry). Versions still live never
 *  count, and a marks array/record the live content also holds (by
 *  identity) never counts either; one shared by several retained
 *  versions charges once. When a version object appears in two separate
 *  chain segments (undo, then a diverging edit), its successor is the
 *  one from its first segment — the estimate can drift by that edit's
 *  diff, never by a whole table more than the cells budget already
 *  tolerates. */
export function undoRetainedBytes(past: Step[], future: Step[], current: Content): number {
  const live = new Set(slotVersionsOf(current).values());
  const liveExcluded = new Set<string[]>();
  const liveBackgrounds = new Set<Record<string, unknown>>();
  for (const data of live) {
    if (data.excluded) liveExcluded.add(data.excluded);
    if (data.cellBackgrounds) liveBackgrounds.add(data.cellBackgrounds);
  }
  const successor = new Map<TableData, TableData | null>();
  const lastInSlot = new Map<string, TableData>();
  for (const content of [...past.map((s) => s.content), current, ...future.map((s) => s.content)]) {
    for (const [slot, data] of slotVersionsOf(content)) {
      const prev = lastInSlot.get(slot);
      if (prev && prev !== data && !successor.has(prev)) successor.set(prev, data);
      if (prev !== data) lastInSlot.set(slot, data);
    }
  }
  for (const data of lastInSlot.values()) if (!successor.has(data)) successor.set(data, null);
  const retained = new Set<TableData>();
  for (const step of [...past, ...future])
    for (const data of slotVersionsOf(step.content).values()) if (!live.has(data)) retained.add(data);
  let bytes = 0;
  const chargedExcluded = new Set<string[]>();
  const chargedBackgrounds = new Set<Record<string, unknown>>();
  for (const data of retained) {
    bytes += data.rows.length * 8;
    bytes += diffRowsBytes(data, successor.get(data) ?? null);
    if (data.excluded && !liveExcluded.has(data.excluded) && !chargedExcluded.has(data.excluded)) {
      chargedExcluded.add(data.excluded);
      bytes += data.excluded.length * 40;
    }
    if (
      data.cellBackgrounds &&
      !liveBackgrounds.has(data.cellBackgrounds) &&
      !chargedBackgrounds.has(data.cellBackgrounds)
    ) {
      chargedBackgrounds.add(data.cellBackgrounds);
      bytes += backgroundEntries(data.cellBackgrounds) * 56;
    }
  }
  return bytes;
}

/** `past` trimmed to the retained-bytes budget: oldest steps drop first
 *  (only steps whose removal frees bytes, until the last resort drops
 *  oldest regardless), and the newest step never drops while another
 *  remains — the same guarantees as `trimUndoPast`, which keeps
 *  applying first. Pure; diff costs ride the WeakMap caches above. */
export function trimUndoPastBytes(
  past: Step[],
  future: Step[],
  current: Content,
  budget: number = UNDO_RETAINED_BYTES_MAX,
): Step[] {
  if (past.length <= 1) return past;
  // Hoist the retained total (sweep 128): recomputing it for `result`
  // on every candidate doubled the scans, and the freeing loop never
  // re-checked the budget, so exceeding it by a little dropped every
  // freeing step instead of just enough oldest steps to meet it.
  let total = undoRetainedBytes(past, future, current);
  if (total <= budget) return past;
  let result = [...past];
  let i = 0;
  while (result.length > 1 && i < result.length - 1 && total > budget) {
    const candidate = [...result.slice(0, i), ...result.slice(i + 1)];
    const candidateTotal = undoRetainedBytes(candidate, future, current);
    if (candidateTotal < total) {
      result = candidate;
      total = candidateTotal;
    } else i++;
  }
  while (result.length > 1 && total > budget) {
    result = result.slice(1);
    total = undoRetainedBytes(result, future, current);
  }
  return result;
}

/** Evict the derived readings (dataset, comma detection, type
 *  readings) of every table version the transition `before` → `after`
 *  leaves outside the keep window: the current content plus the newest
 *  UNDO_CACHED_STEPS steps of each stack. Versions dropped from
 *  history entirely (trimmed, or a redo stack cleared by a new edit)
 *  are evicted too. This is memo invalidation only — a version that
 *  comes back through Undo/Redo re-reads identically — so it can run
 *  inside the reducer without changing its semantics. */
function evictStaleTableCaches(before: ProjectState, after: ProjectState): void {
  const keep = new Set<TableData>(tableVersionsOf(after));
  for (const step of after.past.slice(-UNDO_CACHED_STEPS))
    for (const data of tableVersionsOf(step.content)) keep.add(data);
  for (const step of after.future.slice(-UNDO_CACHED_STEPS))
    for (const data of tableVersionsOf(step.content)) keep.add(data);
  const candidates = new Set<TableData>();
  for (const step of [...before.past, ...before.future, ...after.past, ...after.future])
    for (const data of tableVersionsOf(step.content)) candidates.add(data);
  for (const data of tableVersionsOf(before)) candidates.add(data);
  for (const data of candidates) {
    if (keep.has(data)) continue;
    evictTableDataset(data);
    evictCommaDecimalCache(data);
    evictVariableTypeCaches(data);
    evictAnalysisResults(data);
  }
}

/** Evict every derived cache of every version a whole state holds —
 *  closing a tab drops its state without a load dispatch, so nothing
 *  else would forget its versions: the diff registry's strong
 *  references alone pinned a closed 500k-row tab's tables (~200 MB)
 *  until newer reads pushed them out (L8). Memo invalidation only,
 *  as above: a version another tab still shows re-reads identically. */
export function evictStateTableCaches(state: ProjectState): void {
  const versions = new Set<TableData>(tableVersionsOf(state));
  for (const step of [...state.past, ...state.future])
    for (const data of tableVersionsOf(step.content)) versions.add(data);
  for (const data of versions) {
    evictTableDataset(data);
    evictCommaDecimalCache(data);
    evictVariableTypeCaches(data);
    evictAnalysisResults(data);
  }
}

export type Action =
  | { type: "create"; node: ProjectNode }
  | {
      type: "applyWand";
      nodes: Record<string, ProjectNode>;
      childOrder: Record<string, string[]>;
      activeNodeId: string | null;
    }
  | {
      type: "batchAnalyses";
      nodes: Record<string, ProjectNode>;
      childOrder: Record<string, string[]>;
      activeNodeId: string | null;
    }
  /** `plan` comes from `cloneGraphPlan` (src/lib/clone-graph.ts): the new
   *  nodes and the orders with them in place. One undo step takes the whole
   *  clone back. */
  | { type: "cloneGraph"; plan: ClonePlan }
  /** File ▸ Merge (seq 180): `mergeProjects` (src/lib/project-merge.ts)
   *  already built the merged content — one swap, one undo step, and the
   *  active sheet stays where it was. */
  | {
      type: "mergeProject";
      nodes: Record<string, ProjectNode>;
      rootOrder: string[];
      childOrder: Record<string, string[]>;
      activeNodeId: string | null;
      tableFolders?: TableFolder[];
    }
  | { type: "setActive"; id: string | null }
  | { type: "rename"; id: string; name: string }
  /** Record a transform on a flow sample node (seq 448, F2b): the
   *  transform for the parameter replaces any earlier one for that
   *  parameter (one per parameter — the store keeps no raw copy, so a
   *  second application would compose). One undo step. */
  | { type: "setFlowSampleTransform"; id: string; transform: FlowTransformRef }
  /** Record a gating tree on a flow sample node (seq 450, F3): the whole
   *  tree replaces the previous one (gates are created / edited /
   *  deleted as a tree, never one field at a time). One undo step. */
  | { type: "setFlowSampleGating"; id: string; gating: FlowGatingRef }
  | { type: "remove"; id: string }
  /** The view's last successful live run, kept on the node so a frozen or
   *  orphaned sheet can show it. Not an Undo step (a snapshot, not an edit),
   *  but it does dirty the file — the result is saved with the node. */
  | { type: "cacheAnalysisResult"; id: string; result: AnalysisResult | PluginAnalysisResult }
  /** Drop a run's cached result from its analysis node (state_q16_cancel_job:
   *  a cancel that lands after the run published must purge the result, so
   *  the analysis reads `not_computed` again). Not an Undo step. A frozen
   *  node keeps its result by design — it cannot be running, so a cancel
   *  never targets one. */
  | { type: "clearCachedAnalysisResult"; id: string }
  /** Freeze (or unfreeze) a results sheet: frozen, it shows its cached
   *  result and stops auto-updating when the data change. */
  | { type: "setAnalysisFrozen"; id: string; frozen: boolean }
  /** Freeze (or unfreeze) a data table: frozen, it can't be edited until
   *  unfrozen (Prism's Freeze Sheet). */
  | { type: "setTableFrozen"; id: string; frozen: boolean }
  /** Replace an analysis node's params (a rerun with overrides, via MCP):
   *  the next run — and the UI — see the new params. Orphaned sheets
   *  keep their params (their source table is gone). `name` renames the node
   *  in the same undo step (Change Parameters Apply, seq 373 follow-up):
   *  the title tracks the params. Absent, the title is left alone (the MCP
   *  rerun path, which passes no name). */
  | { type: "setAnalysisParams"; id: string; params: AnalysisParams; name?: string }
  /** Move an orphaned analysis under another table that offers its test
   *  (seq 242): the saved results stay until the re-run lands, and the
   *  orphan flag + source name go away. Refuses anything else. */
  | { type: "repointAnalysis"; id: string; tableId: string }
  /** Change a graph's type (seq 244): the new type's defaults, keeping
   *  the title and the size, and the graph renamed for its new type.
   *  `options` overrides the defaults wholesale (the MCP path, which
   *  merged the caller's options over them already). Refuses a type the
   *  table doesn't offer. */
  | { type: "changeGraphType"; id: string; graphType: GraphType; options?: GraphOptions }
  /** Duplicates a data table together with its analyses and graphs (its family):
   *  the copy takes new data and its analyses follow the copy (Prism 10,
   *  "Repeating an analysis"). Figures are not part of a family and stay put. */
  | { type: "duplicateFamily"; id: string }
  /** A new data table, as one change (bug 142): when `Create an Info sheet
   *  with each new data table` is on, the table gets a linked Info sheet
   *  with it — the path ⌘N, Sidebar + Table, Insert ▸ New Data Table…
   *  and createTableWithData all share. `data`/`name` are the caller's
   *  (createTableWithData's filled data / base name); absent, the type's
   *  defaults and "Table". */
  | { type: "createTable"; id: string; tableType: TableType; data?: TableData; name?: string; summary?: Summary; releaseSource?: ProjectNode["releaseSource"]; expectedProject?: ProjectState }
  /** A new data table with its first graph, as one change (seq 232): the
   *  graph is the first type the table offers, with its defaults. */
  | { type: "createTableWithGraph"; tableType: TableType }
  /** Duplicates one sheet and nothing else (seq 236): the clone takes a
   *  fresh id and a uniquified name and lands right after its source. A
   *  table's children stay behind — Duplicate Family is the one that
   *  copies them. */
  | { type: "duplicateNode"; id: string }
  /** Freeze (or unfreeze) a graph or a figure (seq 237): freezing
   *  snapshots the parent tables' data onto the node, so the sheet draws
   *  the snapshot while the live data keep changing; unfreezing drops the
   *  snapshot and the sheet draws live again. `kind` names the sheet for
   *  the Edit menu ("Undo Freeze Graph"). */
  | { type: "setGraphFrozen"; id: string; kind: "graph" | "figure"; frozen: boolean }
  /** Text/drawing/picture objects on a graph or figure sheet (seq 238):
   *  add one, change one (its id and kind never change), delete one, or
   *  rearrange a selection (stacking order, copy, group/ungroup, delete). */
  | { type: "addDrawingObject"; nodeId: string; object: DrawingObject }
  | {
      type: "updateDrawingObject";
      nodeId: string;
      objectId: string;
      patch: Partial<Omit<DrawingObject, "id" | "kind">>;
    }
  | { type: "deleteDrawingObject"; nodeId: string; objectId: string }
  | { type: "arrangeDrawingObjects"; nodeId: string; op: ArrangeOp; objectIds: string[] }
  /** Placement (seq 415/420): paste copied objects in as one undo step,
   *  set a sheet's ruler guides, or turn its snap on/off. */
  | { type: "addDrawingObjects"; nodeId: string; objects: DrawingObject[] }
  | { type: "setDrawingGuides"; nodeId: string; guides: DrawingGuides | undefined }
  | { type: "setDrawingSnap"; nodeId: string; snap: boolean }
  /** A copy of an item, after it: `copies` gives each item copied its copy's id (a table's
   *  analyses and graphs too, when they are copied with it). */
  | { type: "duplicate"; id: string; copies: Record<string, string> }

  /** `label` names the edit in the Edit menu; `move`: what it renamed or moved. */
  | { type: "updateTable"; id: string; data: TableData; label: string; move?: TableMove }
  /** Remove one data set from a table (seq 309): the table takes its new
   *  data (one undo step with the orphaning), and the analyses that ran on
   *  `setName` become orphaned — frozen results, re-pointable via seq 242 —
   *  as when their table is deleted. */
  | { type: "removeDataSet"; id: string; data: TableData; setName: string; label: string }
  /** Rebuild a Column table as Nested (seq 450): `data` is the table after
   *  the conversion (one undo step with the orphaning), and the analyses
   *  that ran on the Column table become orphaned — frozen results,
   *  re-pointable via seq 242 — as when their table is deleted: a column
   *  test does not run on a nested table. */
  | { type: "convertTableToNested"; id: string; data: TableData; label: string }
  | { type: "updateGraph"; id: string; options: GraphOptions; at: number }
  /** A graph's extra source tables (#48): the ids, in order; empty clears
   *  them (the graph goes back to its primary table alone). */
  | { type: "setGraphSources"; id: string; sourceTableIds: string[]; at: number }
  | { type: "stylePoints"; tableId: string; keys: string[]; style: PointStyle | null; by?: number }

  | { type: "setNotes"; id: string; notes: string; at: number }
  | { type: "setTags"; id: string; tags: TagColor[] }
  /** Replace the project's saved scripts (seq 228) — the Run Script
   *  dialog's Save/Delete and the hooks' checkboxes, one undo step. */
  | { type: "setScripts"; scripts: ProjectScript[] }
  /** Saved layouts (seq 459): a named style preset captured from a graph
   *  (`saveLayout`, `updateLayout`), applied to a graph (`applyLayout`),
   *  renamed (`renameLayout`), or deleted (`deleteLayout`) — each one undo
   *  step. Deleting never touches the graphs that used the layout (they hold
   *  copies of its style, not a reference). */
  | { type: "saveLayout"; id: string; name: string; graphId: string }
  | { type: "applyLayout"; layoutId: string; graphId: string }
  | { type: "renameLayout"; layoutId: string; name: string }
  | { type: "updateLayout"; layoutId: string; graphId: string }
  | { type: "deleteLayout"; layoutId: string }
  /** Table folders (seq 954): create/rename/recolor/fold/delete a
   *  folder, or move a table into one (null: ungrouped). Deleting a
   *  folder keeps its tables. Each one undo step. */
  | { type: "createFolder"; id: string; name: string; color: SheetHighlight; tableId?: string }
  | { type: "renameFolder"; folderId: string; name: string }
  | { type: "setFolderColor"; folderId: string; color: SheetHighlight }
  | {
      type: "setFolderCollapsed";
      folderId: string;
      collapsed: boolean;
      /** Sweep 158: the auto-unfold that reveals the active sheet is
       *  transient — no dirty flag, no undo step, no revision bump.
       *  A manual fold/unfold omits this and stays persisted. */
      transient?: boolean;
    }
  | { type: "deleteFolder"; folderId: string }
  | { type: "setTableFolder"; tableId: string; folderId: string | null }
  /** Batch Magic: several graphs at once, in one undo step. */
  | { type: "updateGraphs"; updates: { id: string; options: GraphOptions }[]; at: number }
  /** Unify (seq 458): `targetIds` take `sourceId`'s style and join its
   *  unify group, in one undo step. The plan comes from `unifyGraphsPlan`
   *  (src/lib/graph-unify.ts); a target nothing maps to is left alone
   *  with its reason, never forced. `groupId` (seq 633) pins the new
   *  group's id when the caller already planned it — so the plan the
   *  caller reports is the plan the reducer applies, not a second roll
   *  of the dice; omitted, the reducer generates one as before. */
  | { type: "unifyGraphs"; sourceId: string; targetIds: string[]; groupId?: string; at: number }
  | { type: "updateInfoSheet"; id: string; info: InfoSheetData; at: number }
  | { type: "updateFloatingNotes"; id: string; notes: FloatingNote[]; at: number }
  /** `highlight`: the sheet's Navigator color, or null to clear it. */
  | { type: "setHighlight"; id: string; highlight: SheetHighlight | null }
  /** Paint (or clear) one results-table cell (seq 325): `key` is a
   *  `"section|row|col"` address, `color` one of Prism's 8 names or null
   *  to clear it. Presentation only — the values never change. */
  | { type: "setResultCellBackground"; id: string; key: string; color: CellBackgroundColor | null }
  /** Compensation applied to a flow sample (seq 447): the matrix +
   *  applied flag recorded on the sample node. */
  | { type: "updateFlowSampleCompensation"; id: string; compensation: FlowCompensationRef; at: number }
  | {
      type: "updateFigure";
      id: string;
      patch: Partial<{
        panels: FigurePanel[];
        grid: FigureGrid;
        figureSize: FigureSize;
        labelStyle: FigureLabelStyle;
        figureTitle: string;
        figureTitleStyle: TextStyle;
        sharedLegend: SharedLegend;
        figureBackground: string;
        dpi: Resolution;
      }>;
      at: number;
    }
  | { type: "undo" }
  | { type: "redo" }
  /** A Prism script's run, as one change ("Run Script"): the engine's whole
   *  resulting project, so one run is one undo step. */
  | {
      type: "applyScript";
      nodes: Record<string, ProjectNode>;
      rootOrder: string[];
      childOrder: Record<string, string[]>;
      activeNodeId: string | null;
      projectName?: string;
    }
  | { type: "openSelector"; selector: Selector }
  | { type: "closeSelector" }
  /** The window's file failed to open (or the record clears): the MCP
   *  server reads it from the snapshot. Not an edit — no revision bump,
   *  no dirty flag, no undo step. */
  | { type: "setOpenError"; error: string | null }
  | { type: "reorderRoot"; order: string[] }
  | { type: "reorderChildren"; parentId: string; order: string[] }
  | {
      type: "load";
      nodes: Record<string, ProjectNode>;
      rootOrder: string[];
      childOrder: Record<string, string[]>;
      activeNodeId: string | null;
      projectName?: string;
      scripts?: ProjectScript[];
      savedLayouts?: SavedLayout[];
      tableFolders?: TableFolder[];
      fileUnknowns?: Record<string, unknown>;
      projectUnknowns?: Record<string, unknown>;
      filePath: string | null;
      /** Changed as it was read (repaired, or from an older Titer): to be saved. */
      edited?: boolean;
    }
  | { type: "markSaved"; filePath: string | null; savedRevision: number }
  /** The file moved on disk (File ▸ Rename… / Move To…, seq 297): the path
   *  changes — not in MUTATING, so the revision doesn't move. Relative
   *  linked-image refs rebase to keep naming the same files (seq 725
   *  fix); when that changes a ref, the project is dirty until the
   *  rebased refs are written, since the moved file still holds the
   *  old spellings. A same-folder rename changes no ref and stays clean. */
  | { type: "relocate"; filePath: string };

const ROOT_NODE_ORDER: readonly NodeType[] = ["table", "info", "figure", "sample", "analysis"];

function nextName(prefix: string, taken: string[]): string {
  const used = new Set<number>();
  const stem = `${prefix} `;
  for (const name of taken) {
    if (!name.startsWith(stem)) continue;
    const suffix = name.slice(stem.length);
    if (/^\d+$/.test(suffix)) used.add(Number(suffix));
  }
  let i = 1;
  while (used.has(i)) i++;
  return `${prefix} ${i}`;
}

/** Preview the same table name the confirmed import will commit. */
export function availableTableName(state: ProjectState, proposed: string): string {
  return uniqueName(proposed, state.rootOrder.map(id => state.nodes[id]?.name ?? ""));
}

/** A node id that does not collide with any node in `nodes`: `base`, or
 *  `base-2`, `base-3`… (#139). Two FCS stems with the same basename must
 *  never share an id — the reducer refuses a duplicate id outright, so
 *  reusing one would silently create nothing while the caller believed
 *  the sample existed. */
export function uniqueNodeId(base: string, nodes: Record<string, ProjectNode>): string {
  if (!Object.hasOwn(nodes, base)) return base;
  let i = 2;
  while (Object.hasOwn(nodes, `${base}-${i}`)) i++;
  return `${base}-${i}`;
}

function genId(type: NodeType): string {
  return `${type}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Where a new root table and its auto-created Info sheet land (bug 142):
 *  the table goes before the first info sheet, figure, sample or orphaned
 *  analysis, like `create` (a table after any of those would reopen as
 *  updated, #22 and #20 remainder); the sheet goes after the LAST existing
 *  info sheet, so a new sheet never jumps ahead of older ones. With no
 *  existing info sheet it sits right after its table. Both stay before any
 *  figure. */
function insertTableAndInfo(
  rootOrder: string[],
  nodes: Record<string, ProjectNode>,
  tableId: string,
  infoId: string | null,
): string[] {
  const firstNonTable = rootOrder.findIndex((id) => {
    const n = nodes[id];
    return (
      n?.type === "info" ||
      n?.type === "figure" ||
      n?.type === "sample" ||
      (n?.type === "analysis" && n.orphaned)
    );
  });
  const tableAt = firstNonTable === -1 ? rootOrder.length : firstNonTable;
  let order = [...rootOrder.slice(0, tableAt), tableId, ...rootOrder.slice(tableAt)];
  if (infoId) {
    const lastInfo = order.findLastIndex((id) => nodes[id]?.type === "info");
    const infoAt = lastInfo === -1 ? tableAt + 1 : lastInfo + 1;
    order = [...order.slice(0, infoAt), infoId, ...order.slice(infoAt)];
  }
  return order;
}

/** A drawing object's id, like the store's `genId` (seq 238). */
function drawingId(): string {
  return `drawing_${Math.random().toString(36).slice(2, 10)}`;
}

export function makeInitialState(): ProjectState {
  const first: ProjectNode = {
    id: genId("table"),
    type: "table",
    name: "Table 1",
    parentId: null,
    tableType: "column",
    data: TABLES.column.defaultData(),
  };
  const nodes = { [first.id]: first };
  const rootOrder = [first.id];
  const childOrder = { [first.id]: [] };
  return {
    nodes,
    rootOrder,
    childOrder,
    activeNodeId: first.id,
    recentNodeIds: [first.id],
    selector: null,
    filePath: null,
    isDirty: false,
    // A fresh project starts clean, so undoing back to this exact
    // content clears the dirty mark again (seq 968).
    savedContent: { nodes, rootOrder, childOrder },
    revision: 0,
    openError: null,
    undoNotice: null,
    past: [],
    future: [],
    lastChange: null,
  };
}

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Drop a frozen graph's extra-table snapshots whose source is gone (#20
 *  remainder): a snapshot rides with its source table, never on its own —
 *  keeping it would carry a deleted table's data in the file forever. */
function pruneFrozenSnapshots(node: ProjectNode, kept: string[]): ProjectNode {
  if (!node.frozenDataByTable) return node;
  const pruned = Object.fromEntries(
    Object.entries(node.frozenDataByTable).filter(([id]) => kept.includes(id)),
  );
  if (Object.keys(pruned).length === Object.keys(node.frozenDataByTable).length) return node;
  const next = { ...node };
  if (Object.keys(pruned).length) next.frozenDataByTable = pruned;
  else delete next.frozenDataByTable;
  return next;
}

function applyAction(state: ProjectState, action: Action): ProjectState {
  switch (action.type) {
    case "create": {
      if (Object.hasOwn(state.nodes, action.node.id)) return state;
      const pid = action.node.parentId;
      // A child hangs off a table — except a flow graph, which hangs off
      // the sample it plots (seq 450). Anything else under a non-table
      // parent is refused.
      if (pid !== null) {
        const parentType = state.nodes[pid]?.type;
        if (parentType !== "table" && !(action.node.type === "graph" && parentType === "sample")) return state;
      }
      // Prism caps a project at 500 info sheets.
      if (
        action.node.type === "info" &&
        Object.values(state.nodes).filter((n) => n.type === "info").length >= MAX_INFO_SHEETS
      )
        return state;
      // Named among the names taken now: a table "Table N" (the smallest free N), an
      // analysis or a graph what it is, with " 2" when a sibling has the name.
      const taken = (pid === null ? state.rootOrder : (state.childOrder[pid] ?? [])).map(
        (id) => state.nodes[id]?.name ?? "",
      );
      // A table computed from another keeps its "<source>, <Transform>" name:
      // numbering it ("…, Log10 1") would hide what it is.
      const from = action.node.transform?.from;
      const suppliedName = action.node.type === "sample" || !!action.node.flowSourceSampleIds?.length;
      const name =
        pid === null && !from && !suppliedName ? nextName(action.node.name, taken) : uniqueName(action.node.name, taken);
      const node = { ...action.node, name };
      const nodes = { ...state.nodes, [node.id]: node };
      // A new table goes before the first info sheet, figure, sample or
      // orphaned analysis at the project root: parseProjectFile reorders
      // rootOrder tables-then-infos-then-figures-then-samples-then-orphans,
      // so a table after any of those would mark every save/load round-trip
      // as updated (#22, #20 remainder). An info sheet goes before the
      // first figure, sample or orphan (after the tables). A figure goes
      // before the first sample or orphan. A table computed from another
      // goes right after its source instead.
      // (Issue #17 remainder) A new sample likewise keeps root groups in
      // file-reader order: it goes before the first analysis at the root.
      const sortsAfter = (id: string): boolean => {
        const n = state.nodes[id];
        if (!n) return false;
        if (n.type === "sample") return true;
        if (n.type === "analysis" && n.orphaned) return true;
        if (node.type === "table") return n.type === "info" || n.type === "figure";
        if (node.type === "info") return n.type === "figure";
        return false;
      };
      const sampleGroup = ROOT_NODE_ORDER.indexOf("sample");
      const insertAt =
        node.type === "table" || node.type === "info" || node.type === "figure"
          ? state.rootOrder.findIndex(sortsAfter)
          : node.type === "sample"
            ? state.rootOrder.findIndex((id) => {
                const existing = state.nodes[id];
                return existing && ROOT_NODE_ORDER.indexOf(existing.type) > sampleGroup;
              })
            : -1;
      const afterSource = from ? state.rootOrder.indexOf(from) : -1;
      const rootOrder =
        pid === null
          ? afterSource >= 0
            ? [...state.rootOrder.slice(0, afterSource + 1), node.id, ...state.rootOrder.slice(afterSource + 1)]
            : insertAt === -1
              ? [...state.rootOrder, node.id]
              : [...state.rootOrder.slice(0, insertAt), node.id, ...state.rootOrder.slice(insertAt)]
          : state.rootOrder;
      const childOrder =
        pid === null
          ? { ...state.childOrder, [node.id]: [] } // a new table starts empty
          : { ...state.childOrder, [pid]: [...(state.childOrder[pid] ?? []), node.id] };
      return {
        ...state,
        nodes,
        rootOrder,
        childOrder,
        activeNodeId: node.id,
        recentNodeIds: pushHistory(state.recentNodeIds, node.id),
        isDirty: true,
      };
    }
    case "applyWand": {
      // The planner (src/lib/wand.ts) already built the new content: one swap,
      // one undo step, and the first created node becomes the active one.
      return { ...state, nodes: action.nodes, childOrder: action.childOrder, activeNodeId: action.activeNodeId, isDirty: true };
    }
    case "batchAnalyses": {
      // The batch planner (src/lib/batch-analysis.ts) already built the new
      // content: one swap, one undo step for the whole batch. A batch
      // that created nothing swaps in copies of the same nodes/lists —
      // that is not an edit (sweep 129 L4).
      const sameNodes =
        Object.keys(action.nodes).length === Object.keys(state.nodes).length &&
        Object.entries(action.nodes).every(([id, node]) => state.nodes[id] === node);
      const sameOrder =
        Object.keys(action.childOrder).length === Object.keys(state.childOrder).length &&
        Object.entries(action.childOrder).every(
          ([id, ids]) =>
            state.childOrder[id]?.length === ids.length && ids.every((child, i) => state.childOrder[id][i] === child),
        );
      if (sameNodes && sameOrder && action.activeNodeId === state.activeNodeId) return state;
      return { ...state, nodes: action.nodes, childOrder: action.childOrder, activeNodeId: action.activeNodeId, isDirty: true };
    }
    case "setActive":
      return {
        ...state,
        activeNodeId: action.id,
        recentNodeIds: action.id ? pushHistory(state.recentNodeIds, action.id) : state.recentNodeIds,
      };
    case "cloneGraph":
      return {
        ...state,
        nodes: { ...state.nodes, ...action.plan.nodes },
        rootOrder: action.plan.rootOrder,
        childOrder: action.plan.childOrder,
        activeNodeId: action.plan.activeNodeId,
        isDirty: true,
      };
    case "mergeProject": {
      const next = {
        ...state,
        nodes: action.nodes,
        rootOrder: action.rootOrder,
        childOrder: action.childOrder,
        activeNodeId: action.activeNodeId,
        isDirty: true,
      };
      if (action.tableFolders?.length) next.tableFolders = action.tableFolders;
      else delete next.tableFolders;
      // Sweep 159: a transient unfold names a folder of the old
      // project; keep only ids the merged folders still hold.
      next.transientUnfoldedFolderIds = (state.transientUnfoldedFolderIds ?? []).filter((id) =>
        (action.tableFolders ?? []).some((f) => f.id === id),
      );
      return next;
    }
    case "rename": {
      const node = state.nodes[action.id];
      if (!node || node.name === action.name) return state;
      // No duplicate sibling names (as renameColumn refuses a duplicate
      // column name): two tables sharing a name would collide in the
      // qualified series names their graphs use. Imported duplicates
      // are untouched — this only refuses a rename into one.
      const siblingTaken = Object.values(state.nodes).some(
        (n) => n.id !== action.id && (n.parentId ?? null) === (node.parentId ?? null) && n.name === action.name,
      );
      if (siblingTaken) return state;
      const nodes = { ...state.nodes, [action.id]: { ...node, name: action.name } };
      if (node.type === "table") {
        // A source table's name is baked into the qualified series names
        // of the graphs that plot it ("Assay 2 — Control"), so renaming
        // the table re-qualifies those graphs' options with it.
        for (const g of Object.values(nodes)) {
          if (g.type !== "graph" || !g.sourceTableIds?.includes(action.id) || !g.graphOptions) continue;
          const remapped = remapQualifiedOptions(g.graphOptions, node.name, action.name);
          if (remapped) nodes[g.id] = { ...g, graphOptions: remapped };
        }
      }
      return { ...state, nodes, isDirty: true };
    }
    case "setFlowSampleTransform": {
      // Seq 448 (F2b): the MCP transform job records what the store just
      // applied, so the `.hlx` file knows the parameter's transform.
      // Refuses anything that isn't a readable sample node.
      const node = state.nodes[action.id];
      if (!node || node.type !== "sample" || !node.flowSample) return state;
      const ref = readFlowSample(node.flowSample);
      if (!ref) return state;
      const transforms = [...(ref.transforms ?? [])];
      const at = transforms.findIndex((t) => t.parameter === action.transform.parameter);
      if (at >= 0) transforms[at] = action.transform;
      else transforms.push(action.transform);
      const nodes = { ...state.nodes, [action.id]: { ...node, flowSample: { ...ref, transforms } } };
      return { ...state, nodes, isDirty: true };
    }
    case "setFlowSampleGating": {
      // Seq 450 (F3): the MCP gate jobs record the validated gating tree
      // on the sample node, so the `.hlx` file knows the gates. Refuses
      // anything that isn't a readable sample node.
      const node = state.nodes[action.id];
      if (!node || node.type !== "sample" || !node.flowSample) return state;
      const ref = readFlowSample(node.flowSample);
      if (!ref) return state;
      const nodes = { ...state.nodes, [action.id]: { ...node, flowSample: { ...ref, gating: action.gating } } };
      return { ...state, nodes, isDirty: true };
    }
    case "remove": {
      const target = state.nodes[action.id];
      const remove = new Set<string>([action.id]);
      // Deleting a data table orphans its analyses (Prism: the results stay,
      // viewable but unchangeable) and deletes its graphs (their data is gone).
      const orphaned: ProjectNode[] = [];
      for (const n of Object.values(state.nodes)) {
        if (n.parentId !== action.id) continue;
        if (target?.type === "table" && n.type === "analysis") orphaned.push(n);
        else remove.add(n.id);
      }
      const nodes: Record<string, ProjectNode> = {};
      for (const [id, n] of Object.entries(state.nodes)) {
        if (remove.has(id)) continue;
        const orphan = orphaned.find((o) => o.id === id);
        // Deleting a table unlinks the info sheets tied to it (they stay,
        // as project info); deleting anything else leaves links alone.
        const unlinked =
          n.type === "info" && n.info?.linkedTableId && remove.has(n.info.linkedTableId)
            ? { ...n, info: { ...n.info, linkedTableId: null } }
            : n;
        // A table computed from the one removed keeps its values, which can be typed from then on.
        const detached =
          unlinked.transform && remove.has(unlinked.transform.from)
            ? (({ transform: _, ...rest }) => rest)(unlinked)
            : unlinked;
        // A graph that plotted the removed table as an extra source (#48)
        // drops that source and keeps plotting the rest; a graph whose
        // primary table was removed is itself removed above. The dropped
        // source's frozen snapshot goes with it (#20 remainder).
        const unsourced =
          detached.type === "graph" && detached.sourceTableIds?.some((id) => remove.has(id))
            ? (() => {
                const kept = detached.sourceTableIds.filter((id) => !remove.has(id));
                const next = { ...detached };
                if (kept.length) next.sourceTableIds = kept;
                else delete next.sourceTableIds;
                // The removed source's frozen snapshot goes with it (#17
                // remainder, #20 remainder), so no stale snapshot rides
                // through save/load.
                return pruneFrozenSnapshots(next, kept);
              })()
            : detached;
        // A graph linked to a removed analysis forgets the link now
        // (seq 729), not on next load: the overlay can never draw from a
        // gone analysis, and keeping the dead id re-saved it until the
        // load-time repair (FF-F13) cleared it with a warning. Undo is
        // one step over the whole removal, so it restores the analysis
        // and the links together.
        const unlinkedAnalysis =
          unsourced.type === "graph" && unsourced.graphOptions
            ? (() => {
                const options = { ...unsourced.graphOptions } as Record<string, unknown>;
                let changed = false;
                for (const key of GRAPH_ANALYSIS_ID_KEYS) {
                  if (typeof options[key] === "string" && remove.has(options[key] as string)) {
                    delete options[key];
                    changed = true;
                  }
                }
                if (Array.isArray(options.sigAnalysisIds)) {
                  const kept = (options.sigAnalysisIds as unknown[]).filter(
                    (v) => !(typeof v === "string" && remove.has(v)),
                  );
                  if (kept.length !== (options.sigAnalysisIds as unknown[]).length) {
                    changed = true;
                    if (kept.length) options.sigAnalysisIds = kept;
                    else delete options.sigAnalysisIds;
                  }
                }
                // Significance pair selections scoped to a removed
                // analysis go with it (sweep 117): scoped keys are
                // "<analysisId>\u0001<pair>" (SIG_PAIR_SCOPE_SEPARATOR
                // in significance-overlay.ts; sweep 179 A2 restored the
                // escape — the literal "^A" never matched), so dead
                // entries otherwise
                // persist in the file forever. Unscoped pairs belong
                // to the singular link — when that link was just
                // removed and no list remains, they would resurface
                // under a future source, so they go too.
                if (Array.isArray(options.sigPairs)) {
                  const singularRemoved =
                    typeof unsourced.graphOptions?.sigAnalysisId === "string" &&
                    remove.has(unsourced.graphOptions.sigAnalysisId);
                  const listRemains =
                    Array.isArray(options.sigAnalysisIds) && options.sigAnalysisIds.length > 0;
                  const kept = (options.sigPairs as unknown[]).filter((v) => {
                    if (typeof v !== "string") return true;
                    const scoped = v.indexOf("\u0001");
                    if (scoped >= 0) return !remove.has(v.slice(0, scoped));
                    return !(singularRemoved && !listRemains);
                  });
                  if (kept.length !== (options.sigPairs as unknown[]).length) {
                    changed = true;
                    if (kept.length) options.sigPairs = kept;
                    else delete options.sigPairs;
                  }
                }
                return changed ? { ...unsourced, graphOptions: options as unknown as typeof unsourced.graphOptions } : unsourced;
              })()
            : unsourced;
        nodes[id] = orphan
          ? { ...orphan, parentId: null, orphaned: true, sourceTableName: target?.name }
          : unlinkedAnalysis;
      }
      const rootOrder = [...state.rootOrder.filter((id) => !remove.has(id)), ...orphaned.map((o) => o.id)];
      // Drop removed tables' order lists, and removed children from surviving lists.
      const childOrder: Record<string, string[]> = {};
      for (const [pid, ids] of Object.entries(state.childOrder)) {
        if (remove.has(pid)) continue;
        childOrder[pid] = ids.filter((id) => !remove.has(id));
      }
      // If the active node was removed, fall back to a surviving table rather
      // than dropping to the empty state while other tables still exist.
      const activeNodeId =
        state.activeNodeId && remove.has(state.activeNodeId) ? (rootOrder[0] ?? null) : state.activeNodeId;
      return { ...state, nodes, rootOrder, childOrder, activeNodeId, isDirty: true };
    }
    case "duplicate": {
      const source = state.nodes[action.id];
      const id = action.copies[action.id];
      if (!source || !id) return state;
      const pid = source.parentId;
      const siblings = pid === null ? state.rootOrder : (state.childOrder[pid] ?? []);
      // "Tumor volume copy", "Tumor volume copy 2"…, as the Finder names copies.
      const taken = siblings.map((s) => state.nodes[s]?.name ?? "");
      const nodes = {
        ...state.nodes,
        // A duplicate keeps the release provenance but never the import
        // operation id — that id names the one delivery that created the
        // original, and receipt reconciliation requires exactly one match.
        [id]: {
          ...source, id, name: uniqueName(`${source.name} copy`, taken),
          ...(source.releaseSource && { releaseSource: withoutImportOperationId(source.releaseSource) }),
        },
      };
      const after = siblings.indexOf(source.id) + 1;
      const placed = [...siblings.slice(0, after), id, ...siblings.slice(after)];
      if (pid !== null)
        return { ...state, nodes, childOrder: { ...state.childOrder, [pid]: placed }, activeNodeId: id, isDirty: true };
      if (source.type !== "table") return { ...state, nodes, rootOrder: placed, activeNodeId: id, isDirty: true };
      // A table's analyses and graphs copied with it keep their names; its graphs draw the
      // copies' analyses (their stars, their fits), so of the copy's data.
      const children = (state.childOrder[source.id] ?? []).filter((c) => action.copies[c]);
      const copyOf = (c: string | undefined) => (c === undefined ? undefined : (action.copies[c] ?? c));
      for (const c of children) {
        const child = state.nodes[c];
        const o = child.graphOptions;
        // Every analysis link re-points at the copied analysis (and the
        // sigAnalysisIds array too) — the same remap `duplicateFamily`
        // does — so the copy plots the copies' fits and stars, not the
        // originals'. A link outside the copied family keeps pointing at
        // the original, which still exists.
        const next = o ? { ...o } : undefined;
        if (next) {
          const options = next as unknown as Record<string, unknown>;
          for (const key of GRAPH_ANALYSIS_ID_KEYS) {
            const v = options[key];
            if (typeof v === "string") options[key] = copyOf(v);
          }
          if (Array.isArray(options.sigAnalysisIds)) {
            options.sigAnalysisIds = (options.sigAnalysisIds as unknown[]).map((v) =>
              typeof v === "string" ? copyOf(v) : v,
            );
          }
        }
        nodes[action.copies[c]] = {
          ...child,
          id: action.copies[c],
          parentId: id,
          ...(next && { graphOptions: next }),
        };
      }
      return {
        ...state,
        nodes,
        rootOrder: placed,
        childOrder: { ...state.childOrder, [id]: children.map((c) => action.copies[c]) },
        activeNodeId: id,
        isDirty: true,
      };
    }
    case "cacheAnalysisResult": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "analysis" || node.frozen || node.orphaned) return state;
      if (node.cachedResult === action.result) return state;
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: { ...node, cachedResult: action.result } },
        isDirty: true,
      };
    }
    case "clearCachedAnalysisResult": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "analysis" || node.frozen || !node.cachedResult) return state;
      const next = { ...node };
      delete next.cachedResult;
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: next },
        isDirty: true,
      };
    }
    case "setAnalysisFrozen": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "analysis" || node.orphaned) return state;
      if (node.frozen === true ? action.frozen : !action.frozen) return state;
      const next = { ...node };
      if (action.frozen) next.frozen = true;
      else delete next.frozen;
      return { ...state, nodes: { ...state.nodes, [action.id]: next }, isDirty: true };
    }
    case "setTableFrozen": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "table") return state;
      if (node.frozen === true ? action.frozen : !action.frozen) return state;
      const next = { ...node };
      if (action.frozen) next.frozen = true;
      else delete next.frozen;
      return { ...state, nodes: { ...state.nodes, [action.id]: next }, isDirty: true };
    }
    case "setAnalysisParams": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "analysis" || node.orphaned) return state;
      return {
        ...state,
        nodes: {
          ...state.nodes,
          [action.id]: {
            ...node,
            analysisParams: action.params,
            ...(action.name !== undefined ? { name: action.name } : {}),
          },
        },
        isDirty: true,
      };
    }
    case "repointAnalysis": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "analysis" || !node.orphaned) return state;
      const table = state.nodes[action.tableId];
      if (!table || table.type !== "table") return state;
      if (!repointCandidates(node, state.nodes).some((t) => t.id === action.tableId)) return state;
      // The saved results stay (the re-run lands on next view); the orphan
      // flag is cleared explicitly and the source name and the removed set
      // go away with it — the reader drops orphanedDataSet whenever the
      // analysis isn't orphaned, so keeping it would reopen as updated.
      const { sourceTableName: _, orphanedDataSet: _removed, ...kept } = node;
      const nodes = {
        ...state.nodes,
        [action.id]: { ...kept, parentId: action.tableId, orphaned: false },
      };
      return {
        ...state,
        nodes,
        rootOrder: state.rootOrder.filter((id) => id !== action.id),
        childOrder: {
          ...state.childOrder,
          [action.tableId]: [...(state.childOrder[action.tableId] ?? []), action.id],
        },
        activeNodeId: action.id,
        isDirty: true,
      };
    }
    case "changeGraphType": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "graph" || node.graphType === action.graphType) return state;
      const parent = node.parentId ? state.nodes[node.parentId] : undefined;
      // FlowJo (seq 450): a flow graph hangs off its sample, not a table —
      // changing between flow types keeps the sample, the parameters and
      // the population it plots (only the type's own defaults refresh).
      if (parent?.type === "sample" && node.graphType?.startsWith("flow-") && action.graphType.startsWith("flow-")) {
        const oldOptions = node.graphOptions;
        const keptFlow = oldOptions
          ? Object.fromEntries(
              (
                [
                  "flowSampleId",
                  "flowXParam",
                  "flowYParam",
                  "flowBins",
                  "flowDownsampleCap",
                  "flowPopulationId",
                  "flowPopulationIds",
                ] as const
              )
                .map((k) => [k, oldOptions[k]] as const)
                .filter(([, v]) => v !== undefined),
            )
          : {};
        // A histogram changing into a 2-D type gains its Y parameter from
        // the sample (its second parameter, else its first) — a graph with
        // no Y parameter draws axes only.
        const sampleParams = parent.flowSample?.parameters.map((p) => p.name) ?? [];
        const missingY =
          action.graphType !== "flow-histogram" &&
          keptFlow.flowXParam !== undefined &&
          keptFlow.flowYParam === undefined
            ? (sampleParams[1] ?? sampleParams[0])
            : undefined;
        const options = action.options ?? {
          ...newGraphOptions(action.graphType),
          ...keptFlow,
          ...(missingY !== undefined ? { flowYParam: missingY } : {}),
          ...(oldOptions ? { title: oldOptions.title, width: oldOptions.width, height: oldOptions.height } : {}),
        };
        return {
          ...state,
          nodes: {
            ...state.nodes,
            [action.id]: { ...node, graphType: action.graphType, name: GRAPHS[action.graphType].label, graphOptions: options },
          },
          isDirty: true,
        };
      }
      const table = parent;
      if (!table || table.type !== "table") return state;
      const tableType = table.tableType;
      if (!tableType) return state;
      if (!GRAPH_OPTIONS_BY_TABLE[tableType].some((o) => o.value === action.graphType)) return state;
      const oldOptions = node.graphOptions;
      const options = action.options ?? {
        ...newGraphOptions(action.graphType, table.data?.errorFormat),
        ...(oldOptions ? { title: oldOptions.title, width: oldOptions.width, height: oldOptions.height } : {}),
      };
      return {
        ...state,
        nodes: {
          ...state.nodes,
          [action.id]: { ...node, graphType: action.graphType, name: GRAPHS[action.graphType].label, graphOptions: options },
        },
        isDirty: true,
      };
    }
    case "duplicateFamily": {
      const source = state.nodes[action.id];
      if (!source || source.type !== "table") return state;
      // The copy's name: "<source> copy", uniquified among the root tables
      // ("<source> copy 2", …) when a copy already exists.
      const taken = state.rootOrder.map((id) => state.nodes[id]?.name ?? "");
      const newTableId = genId("table");
      const copy: ProjectNode = {
        ...source,
        id: newTableId,
        name: uniqueName(`${source.name} copy`, taken),
        data: source.data ? JSON.parse(JSON.stringify(source.data)) : undefined,
        floatingNotes: source.floatingNotes
          ? JSON.parse(JSON.stringify(source.floatingNotes))
          : undefined,
      };
      // A frozen table's copy starts editable: freezing is the source's
      // state, not the copy's (seq 165).
      delete copy.frozen;
      // The copy keeps the release provenance but never the import
      // operation id (see the `duplicate` case).
      if (copy.releaseSource) copy.releaseSource = withoutImportOperationId(copy.releaseSource);
      // Every child (analysis or graph, in sidebar order) is cloned with a
      // fresh id and re-parented to the copy; its params/options are deep
      // copies, so editing the copy's family never touches the source's.
      const childIds = state.childOrder[action.id] ?? [];
      // Pass 1 — fresh ids for every child, before any link is remapped: a
      // graph's link may point at an analysis cloned later in the order.
      const idMap: Record<string, string> = {};
      for (const childId of childIds) {
        const child = state.nodes[childId];
        if (child) idMap[childId] = genId(child.type);
      }
      const clonedChildren: ProjectNode[] = childIds.flatMap((childId) => {
        const child = state.nodes[childId];
        if (!child) return [];
        // A cloned graph's analysis links re-point at the cloned analyses
        // (Issue 18): without this the copy plots the new table's points
        // under the ORIGINAL table's regression line, significance stars,
        // PCA biplot or clusters — and deleting the original then leaves
        // dangling links. A link to an analysis outside this family was
        // not cloned, so it keeps pointing at the original: the analysis
        // still exists, exactly as Clone Graph does.
        const graphOptions = child.graphOptions
          ? JSON.parse(JSON.stringify(child.graphOptions))
          : undefined;
        if (graphOptions) {
          const options = graphOptions as Record<string, unknown>;
          for (const key of GRAPH_ANALYSIS_ID_KEYS) {
            const id = options[key];
            if (typeof id === "string" && idMap[id]) options[key] = idMap[id];
          }
          if (Array.isArray(options.sigAnalysisIds)) {
            options.sigAnalysisIds = (options.sigAnalysisIds as unknown[]).map((id) =>
              typeof id === "string" && idMap[id] ? idMap[id] : id,
            );
          }
        }
        return [
          {
            ...child,
            id: idMap[childId],
            parentId: newTableId,
            analysisParams: child.analysisParams
              ? JSON.parse(JSON.stringify(child.analysisParams))
              : undefined,
            graphOptions,
            floatingNotes: child.floatingNotes
              ? JSON.parse(JSON.stringify(child.floatingNotes))
              : undefined,
          },
        ];
      });
      const nodes = { ...state.nodes, [newTableId]: copy };
      for (const child of clonedChildren) nodes[child.id] = child;
      const sourceIndex = state.rootOrder.indexOf(action.id);
      const rootOrder = [
        ...state.rootOrder.slice(0, sourceIndex + 1),
        newTableId,
        ...state.rootOrder.slice(sourceIndex + 1),
      ];
      const childOrder = {
        ...state.childOrder,
        [newTableId]: clonedChildren.map((c) => c.id),
      };
      return { ...state, nodes, rootOrder, childOrder, activeNodeId: newTableId, isDirty: true };
    }
    case "createTable": {
      // Check at reduction time too. A queued tab switch or reload may
      // have landed between confirmation and this dispatch.
      if (action.expectedProject && action.expectedProject !== state) return state;
      // One change (bug 142): a new data table, as ⌘N, Sidebar + Table,
      // Insert ▸ New Data Table… and createTableWithData all make it — with
      // a linked Info sheet when `Create an Info sheet with each new data
      // table` is on. One undo takes the table + its sheet back together.
      if (Object.hasOwn(state.nodes, action.id)) return state;
      const taken = state.rootOrder.map((id) => state.nodes[id]?.name ?? "");
      const table: ProjectNode = {
        id: action.id,
        type: "table",
        name: action.expectedProject && action.name ? availableTableName(state, action.name) : nextName(action.name ?? "Table", taken),
        parentId: null,
        tableType: action.tableType,
        data: action.data ?? TABLES[action.tableType].defaultData(action.summary),
        ...(action.releaseSource && { releaseSource: action.releaseSource }),
      };
      const nodes = { ...state.nodes, [action.id]: table };
      let infoId: string | null = null;
      if (
        loadAutoCreateInfo() &&
        Object.values(state.nodes).filter((n) => n.type === "info").length < MAX_INFO_SHEETS
      ) {
        infoId = genId("info");
        nodes[infoId] = {
          id: infoId,
          type: "info",
          name: nextName("Info Sheet", [...taken, table.name]),
          parentId: null,
          info: { ...newInfoSheetData(), linkedTableId: action.id },
        };
      }
      return {
        ...state,
        nodes,
        rootOrder: insertTableAndInfo(state.rootOrder, state.nodes, action.id, infoId),
        childOrder: { ...state.childOrder, [action.id]: [] },
        activeNodeId: action.id,
        recentNodeIds: pushHistory(state.recentNodeIds, action.id),
        isDirty: true,
      };
    }
    case "createTableWithGraph": {
      // The graph is the first type the table offers (Prism's New Data Table
      // and Graph makes the table's default graph); both land in one undo step.
      const offered = GRAPH_OPTIONS_BY_TABLE[action.tableType];
      if (!offered.length) return state;
      const graphType = offered[0].value as GraphType;
      const tableId = genId("table");
      const graphId = genId("graph");
      const taken = state.rootOrder.map((id) => state.nodes[id]?.name ?? "");
      const table: ProjectNode = {
        id: tableId,
        type: "table",
        name: nextName("Table", taken),
        parentId: null,
        tableType: action.tableType,
        data: TABLES[action.tableType].defaultData(),
      };
      const graph: ProjectNode = {
        id: graphId,
        type: "graph",
        name: GRAPHS[graphType].label,
        parentId: tableId,
        graphType,
        graphOptions: loadAutocompleteTitles()
          ? { ...newGraphOptions(graphType, table.data?.errorFormat), title: table.name }
          : newGraphOptions(graphType, table.data?.errorFormat),
      };
      const nodes = { ...state.nodes, [tableId]: table, [graphId]: graph };
      // Info auto-create (seq 225 remainder L13): when the preference is
      // on, the new table gets a linked Info sheet with it, as Prism does.
      // Off by default — a fresh table starts bare, as before. The sheet
      // is uniquely named, capped at MAX_INFO_SHEETS, and lands after any
      // older info sheets (bug 142) instead of ahead of them.
      let infoId: string | null = null;
      if (
        loadAutoCreateInfo() &&
        Object.values(state.nodes).filter((n) => n.type === "info").length < MAX_INFO_SHEETS
      ) {
        infoId = genId("info");
        nodes[infoId] = {
          id: infoId,
          type: "info",
          name: nextName("Info Sheet", taken),
          parentId: null,
          info: { ...newInfoSheetData(), linkedTableId: tableId },
        };
      }
const rootOrder = insertTableAndInfo(state.rootOrder, state.nodes, tableId, infoId);
      const childOrder = { ...state.childOrder, [tableId]: [graphId] };
      return { ...state, nodes, rootOrder, childOrder, activeNodeId: graphId, isDirty: true };
    }
    case "duplicateNode": {
      const source = state.nodes[action.id];
      if (!source) return state;
      // A true copy: fresh id, deep-copied fields (editing the clone never
      // touches the source), a uniquified name among its siblings — and no
      // children, even for a table (its family stays behind).
      const clone: ProjectNode = JSON.parse(JSON.stringify(source));
      clone.id = genId(source.type);
      // The clone keeps the release provenance but never the import
      // operation id (see the `duplicate` case).
      if (clone.releaseSource) clone.releaseSource = withoutImportOperationId(clone.releaseSource);
      const siblings =
        source.parentId === null ? state.rootOrder : (state.childOrder[source.parentId] ?? []);
      clone.name = uniqueName(
        source.name,
        siblings.map((id) => state.nodes[id]?.name ?? ""),
      );
      const nodes = { ...state.nodes, [clone.id]: clone };
      if (source.parentId === null) {
        const idx = state.rootOrder.indexOf(action.id);
        const rootOrder = [
          ...state.rootOrder.slice(0, idx + 1),
          clone.id,
          ...state.rootOrder.slice(idx + 1),
        ];
        return {
          ...state,
          nodes,
          rootOrder,
          childOrder: { ...state.childOrder, [clone.id]: [] },
          activeNodeId: clone.id,
          isDirty: true,
        };
      }
      const list = state.childOrder[source.parentId] ?? [];
      const idx = list.indexOf(action.id);
      return {
        ...state,
        nodes,
        childOrder: {
          ...state.childOrder,
          [source.parentId]: [...list.slice(0, idx + 1), clone.id, ...list.slice(idx + 1)],
        },
        activeNodeId: clone.id,
        isDirty: true,
      };
    }
    case "setGraphFrozen": {
      const node = state.nodes[action.id];
      if (!node || node.type !== action.kind) return state;
      if (action.frozen ? node.frozen : !node.frozen) return state;
      const next: ProjectNode = { ...node };
      if (action.frozen) {
        if (node.type === "graph") {
          const parent = node.parentId ? state.nodes[node.parentId] : undefined;
          if (!parent?.data) return state; // nothing to freeze from
          next.frozen = true;
          next.frozenData = JSON.parse(JSON.stringify(parent.data));
          // A multi-table graph (#48) snapshots its extra tables too —
          // otherwise the frozen graph's secondary series still follow
          // live edits (Issue #17 remainder).
          const extraByTable: Record<string, TableData> = {};
          for (const id of node.sourceTableIds ?? []) {
            const table = state.nodes[id];
            if (table?.data) extraByTable[id] = JSON.parse(JSON.stringify(table.data));
          }
          if (Object.keys(extraByTable).length) next.frozenDataByTable = extraByTable;
          else delete next.frozenDataByTable;
          delete next.frozenDataByGraph;
          delete next.frozenResultsByAnalysis;
        } else {
          const byGraph: Record<string, TableData> = {};
          const byTable: Record<string, TableData> = {};
          for (const panel of node.panels ?? []) {
            const graph = state.nodes[panel.graphId];
            if (!graph || graph.type !== "graph") continue;
            // An already-frozen graph keeps its own snapshot: freezing
            // the figure must not overwrite the panel with the live
            // table (Issue #73).
            const parent = graph.parentId ? state.nodes[graph.parentId] : undefined;
            const primary = graph.frozen && graph.frozenData ? graph.frozenData : parent?.data;
            if (primary) byGraph[panel.graphId] = JSON.parse(JSON.stringify(primary));
            // A multi-table graph's extra tables snapshot with the
            // figure too — otherwise the frozen figure's secondary
            // series follow live edits (Issue #73). An already-frozen
            // graph contributes its own extra snapshots, as with the
            // primary table.
            for (const id of graph.sourceTableIds ?? []) {
              const extra =
                graph.frozen && graph.frozenDataByTable?.[id]
                  ? graph.frozenDataByTable[id]
                  : state.nodes[id]?.data;
              if (extra) byTable[id] = JSON.parse(JSON.stringify(extra));
            }
          }
          // Results panels (seq 324) snapshot beside the graphs: each
          // bound analysis's cached result as it is now (an already-
          // frozen analysis keeps its own — its cachedResult IS its
          // frozen result). A panel whose analysis has not computed
          // snapshots nothing and follows the live result on unfreeze.
          const byResults: Record<string, AnalysisResult> = {};
          for (const panel of node.panels ?? []) {
            if (panel.kind !== "results" || !panel.analysisId) continue;
            const cached = state.nodes[panel.analysisId]?.cachedResult;
            if (cached && "stats" in cached) byResults[panel.analysisId] = JSON.parse(JSON.stringify(cached));
          }
          if (!Object.keys(byGraph).length && !Object.keys(byResults).length) return state; // nothing to freeze from
          next.frozen = true;
          next.frozenDataByGraph = byGraph;
          if (Object.keys(byResults).length) next.frozenResultsByAnalysis = byResults;
          else delete next.frozenResultsByAnalysis;
          if (Object.keys(byTable).length) next.frozenDataByTable = byTable;
          else delete next.frozenDataByTable;
          delete next.frozenData;
        }
      } else {
        delete next.frozen;
        delete next.frozenData;
        delete next.frozenDataByGraph;
        delete next.frozenDataByTable;
        delete next.frozenResultsByAnalysis;
      }
      return { ...state, nodes: { ...state.nodes, [action.id]: next }, isDirty: true };
    }
    case "addDrawingObject": {
      const node = state.nodes[action.nodeId];
      if (!node || (node.type !== "graph" && node.type !== "figure")) return state;
      const objects = [...(node.drawingObjects ?? []), action.object];
      return {
        ...state,
        nodes: { ...state.nodes, [action.nodeId]: { ...node, drawingObjects: objects } },
        isDirty: true,
      };
    }
    case "updateDrawingObject": {
      const node = state.nodes[action.nodeId];
      if (!node || (node.type !== "graph" && node.type !== "figure")) return state;
      const objects = node.drawingObjects ?? [];
      const idx = objects.findIndex((o) => o.id === action.objectId);
      if (idx === -1) return state;
      // Placement guards (seq 416–421, 425): a locked object takes no
      // geometry or rotation change (its text, style, crop and lock may
      // still change — unlock it first to move it); typed geometry is
      // clamped as a drag would clamp it; rotation/crop/lock normalize
      // to their stored forms (0 rotation, full crop and unlocked all
      // omit the field).
      const patch: Partial<DrawingObject> = { ...action.patch };
      if (objects[idx].locked) {
        delete patch.x;
        delete patch.y;
        delete patch.width;
        delete patch.height;
        delete patch.rotation;
      }
      const clamped = clampPlacementPatch(patch);
      for (const key of ["x", "y", "width", "height"] as const) if (!(key in clamped)) delete patch[key];
      Object.assign(patch, clamped);
      const remove: (keyof DrawingObject)[] = [];
      if ("rotation" in patch) {
        const rotation = storedRotation(patch.rotation);
        if (rotation === undefined) remove.push("rotation");
        else patch.rotation = rotation;
      }
      if ("crop" in patch) {
        const crop = normalizeCrop(patch.crop);
        if (crop === undefined) remove.push("crop");
        else patch.crop = crop;
      }
      if ("locked" in patch) {
        if (patch.locked === true) patch.locked = true;
        else remove.push("locked");
      }
      if (!Object.keys(patch).length) return state;
      const merged: DrawingObject = { ...objects[idx], ...patch };
      for (const key of remove) delete merged[key];
      // Sweep 129 L4: a patch that normalizes to the current object
      // (rotation 0 on an unrotated object, a full crop, locked:false)
      // is not an edit.
      if (JSON.stringify(merged) === JSON.stringify(objects[idx])) return state;
      const next = [...objects];
      next[idx] = merged;
      return {
        ...state,
        nodes: { ...state.nodes, [action.nodeId]: { ...node, drawingObjects: next } },
        isDirty: true,
      };
    }
    case "deleteDrawingObject": {
      const node = state.nodes[action.nodeId];
      if (!node || (node.type !== "graph" && node.type !== "figure")) return state;
      const objects = (node.drawingObjects ?? []).filter((o) => o.id !== action.objectId);
      if (objects.length === (node.drawingObjects ?? []).length) return state;
      const next: ProjectNode = { ...node };
      if (objects.length) next.drawingObjects = objects;
      else delete next.drawingObjects;
      return { ...state, nodes: { ...state.nodes, [action.nodeId]: next }, isDirty: true };
    }
    case "arrangeDrawingObjects": {
      const node = state.nodes[action.nodeId];
      if (!node || (node.type !== "graph" && node.type !== "figure")) return state;
      const objects = [...(node.drawingObjects ?? [])];
      const selected = action.objectIds.filter((id) => objects.some((o) => o.id === id));
      if (!selected.length) return state;
      const selectedSet = new Set(selected);
      let next: DrawingObject[];
      switch (action.op) {
        case "bring-to-front":
          next = [...objects.filter((o) => !selectedSet.has(o.id)), ...objects.filter((o) => selectedSet.has(o.id))];
          break;
        case "send-to-back":
          next = [...objects.filter((o) => selectedSet.has(o.id)), ...objects.filter((o) => !selectedSet.has(o.id))];
          break;
        case "bring-forward": {
          // Last-to-first, so one swap never disturbs the next.
          next = [...objects];
          for (let i = next.length - 1; i >= 0; i--) {
            if (selectedSet.has(next[i].id) && i + 1 < next.length && !selectedSet.has(next[i + 1].id)) {
              [next[i], next[i + 1]] = [next[i + 1], next[i]];
            }
          }
          break;
        }
        case "send-backward": {
          next = [...objects];
          for (let i = 0; i < next.length; i++) {
            if (selectedSet.has(next[i].id) && i > 0 && !selectedSet.has(next[i - 1].id)) {
              [next[i], next[i - 1]] = [next[i - 1], next[i]];
            }
          }
          break;
        }
        case "duplicate": {
          // Each copy lands right after its original, with a fresh id.
          next = [];
          for (const o of objects) {
            next.push(o);
            if (selectedSet.has(o.id)) next.push({ ...JSON.parse(JSON.stringify(o)), id: drawingId() });
          }
          break;
        }
        case "group": {
          const groupId = `group_${Math.random().toString(36).slice(2, 10)}`;
          next = objects.map((o) => (selectedSet.has(o.id) ? { ...o, groupId } : o));
          break;
        }
        case "ungroup":
          next = objects.map((o) => {
            if (!selectedSet.has(o.id) || !o.groupId) return o;
            const { groupId: _, ...rest } = o;
            return rest;
          });
          break;
        case "delete":
          next = objects.filter((o) => !selectedSet.has(o.id));
          break;
        case "align-left":
        case "align-center":
        case "align-right":
        case "align-top":
        case "align-middle":
        case "align-bottom": {
          // Align (seq 419): locked objects neither move nor set the box.
          const edge = action.op.slice("align-".length) as AlignEdge;
          const patches = alignObjects(objects, selectedSet, edge);
          next = objects.map((o) => {
            const p = patches.get(o.id);
            return p ? { ...o, ...p } : o;
          });
          break;
        }
        case "distribute-horizontal":
        case "distribute-vertical": {
          const patches = distributeObjects(
            objects,
            selectedSet,
            action.op === "distribute-horizontal" ? "horizontal" : "vertical",
          );
          next = objects.map((o) => {
            const p = patches.get(o.id);
            return p ? { ...o, ...p } : o;
          });
          break;
        }
        case "lock":
        case "unlock": {
          const patches = lockPatches(objects, selectedSet, action.op === "lock");
          next = objects.map((o) => {
            if (!patches.has(o.id)) return o;
            if (action.op === "lock") return { ...o, locked: true };
            const { locked: _locked, ...rest } = o;
            return rest;
          });
          break;
        }
      }
      if (next.length === objects.length && next.every((o, i) => o === objects[i])) return state;
      const out: ProjectNode = { ...node };
      if (next.length) out.drawingObjects = next;
      else delete out.drawingObjects;
      return { ...state, nodes: { ...state.nodes, [action.nodeId]: out }, isDirty: true };
    }
    case "addDrawingObjects": {
      // A paste (seq 415): every object lands in one undo step; ids that
      // collide with the sheet's are skipped rather than duplicated.
      const node = state.nodes[action.nodeId];
      if (!node || (node.type !== "graph" && node.type !== "figure") || !action.objects.length) return state;
      const existing = new Set((node.drawingObjects ?? []).map((o) => o.id));
      const fresh = action.objects.filter((o) => !existing.has(o.id));
      if (!fresh.length) return state;
      return {
        ...state,
        nodes: {
          ...state.nodes,
          [action.nodeId]: { ...node, drawingObjects: [...(node.drawingObjects ?? []), ...fresh] },
        },
        isDirty: true,
      };
    }
    case "setDrawingGuides": {
      const node = state.nodes[action.nodeId];
      if (!node || (node.type !== "graph" && node.type !== "figure")) return state;
      const guides = normalizeGuides(action.guides);
      // Sweep 129 L4: unchanged guides are not an edit.
      if (JSON.stringify(guides ?? null) === JSON.stringify(node.drawingGuides ?? null)) return state;
      const next: ProjectNode = { ...node };
      if (guides) next.drawingGuides = guides;
      else delete next.drawingGuides;
      return { ...state, nodes: { ...state.nodes, [action.nodeId]: next }, isDirty: true };
    }
    case "setDrawingSnap": {
      const node = state.nodes[action.nodeId];
      if (!node || (node.type !== "graph" && node.type !== "figure")) return state;
      // Sweep 129 L4: unchanged snap is not an edit (on is the default,
      // stored as absence).
      if (action.snap === (node.drawingSnap !== false)) return state;
      const next: ProjectNode = { ...node };
      // On is the default: only the off choice is stored.
      if (action.snap) delete next.drawingSnap;
      else next.drawingSnap = false;
      return { ...state, nodes: { ...state.nodes, [action.nodeId]: next }, isDirty: true };
    }
    case "updateTable": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "table" || node.frozen) return state;
      // Sweep 129 L4: writing back the very data object the table
      // already holds (an identity-permutation sort returns it) is
      // not an edit — no dirty flag, undo step, or cache drop. A move
      // still applies: it carries renames the data alone doesn't.
      if (action.data === node.data && !action.move) return state;
      const nodes = { ...state.nodes };
      // TITER-588 follow-up 3: a fit pinned by column index to a column
      // this edit deletes is orphaned — frozen results, re-pointable (seq
      // 242) — instead of keeping the old slot, which a same-titled
      // surviving column would silently rebind it to. Survivors remap
      // through `permuted` in followTable above. The update below drops
      // cachedResult from child analyses (Issue 33) — but an orphaned
      // analysis keeps its frozen result (seq 309), so snapshot the doomed
      // fits' results first and restore them when orphaning.
      // id → the table it was pinned under (its source name for the orphan
      // banner, its parent for the child-order repair below).
      const doomedIds = new Map<string, { sourceName: string; parentId: string }>();
      if (action.move?.deleted?.length) {
        const gone = new Set(action.move.deleted.map((d) => d.index));
        const collect = (tableId: string) => {
          for (const child of Object.values(nodes)) {
            if (child.type !== "analysis" || child.parentId !== tableId) continue;
            const yColumn = (child.analysisParams as { yColumn?: number } | undefined)?.yColumn;
            if (yColumn !== undefined && gone.has(yColumn + 1))
              doomedIds.set(child.id, { sourceName: nodes[tableId]!.name, parentId: tableId });
          }
        };
        collect(action.id);
        // The update recursion below also reaches every non-frozen table
        // computed from this one (and from those): their child fits are
        // pinned to columns of the regenerated table at the same indexes,
        // so a deleted index orphans theirs too — otherwise such a fit
        // silently re-runs on whatever column lands in its slot. Frozen
        // transformed tables keep their values and are not reached.
        const reached = new Set([action.id]);
        const queue = [action.id];
        while (queue.length) {
          const from = queue.shift()!;
          for (const t of Object.values(nodes)) {
            if (t.type !== "table" || t.transform?.from !== from || t.frozen || reached.has(t.id)) continue;
            reached.add(t.id);
            queue.push(t.id);
            collect(t.id);
          }
        }
      }
      const frozenResults = new Map(
        [...doomedIds.keys()]
          .map((id) => nodes[id]!)
          .filter((d) => d.cachedResult != null)
          .map((d) => [d.id, d.cachedResult] as const),
      );
      // The table, then the tables computed from it (and from those) take their new values.
      const update = (id: string, data: TableData) => {
        const before = nodes[id];
        // A calculated variable follows every edit to its table — typing a
        // source value, pasting, inserting rows, an MCP write — because the
        // recompute runs here, the one funnel every edit passes through. A
        // table computed from another (a Transform) never recomputes: its
        // values come from its source table, not from formulas. A Multiple
        // Variables table's types are re-detected here too (gray in Prism):
        // an auto type follows the values the user just typed, a manual
        // type (orange) sticks; a Transform keeps its computed types as-is.
        if (!before.transform) data = recomputeCalculated(data, before.data);
        // An A1 cell formula (seq 944) follows every edit the same way, after
        // any calculated variable it reads: its value is re-derived here, the
        // one funnel every edit passes through. No-op (same object) when the
        // table holds no cell formula.
        if (!before.transform) data = resolveCellFormulas(data);
        if (!before.transform && before.tableType === "multiple") data = refreshVariableTypes(data);
        // The stored level orders are maintained by the same funnel (seq 340):
        // a new level appends at the end, a level whose rows are gone drops out.
        if (!before.transform && before.tableType === "multiple") data = refreshLevelOrder(data);
        nodes[id] = { ...before, data };
        // The table's analyses and graphs follow its renamed columns and groups, its moved
        // rows and its deleted columns.
        const columnsChanged = data.columns.join("\n") !== before.data?.columns.join("\n");
        if (action.move || columnsChanged) {
          for (const child of Object.values(nodes)) {
            if (child.parentId === id) {
              const followed = followTable(child, action.move ?? {}, data.columns);
              // A multi-table graph's point styles on its *extra* tables
              // aren't in this table's columns, so `followTable` drops
              // them — put them back (their rows may have moved; the
              // styles stay, on their original rows).
              nodes[child.id] = restoreForeignPoints(child, followed, nodes);
            }
          }
        }
        // Its values changed, not only a column's width: the tables computed from it follow.
        const old = before.data;
        const same = (k: "rows" | "columns" | "excluded" | "cellBackgrounds" | "groups" | "replicates" | "rowGroups") =>
          old?.[k] === data[k];
        // Issue 33 remainder: a metadata-only edit stales the old numbers
        // too — the X conversion is what an XY analysis reads, a hand-set
        // variable type decides how a column is analysed, a level order
        // feeds the analysis, and the row-group bands are a grouped
        // table's third factor — but none of them moves `rows` or `columns`,
        // so the value check above passes them by. Compare by value: the
        // refreshes above return the same object when nothing moved, so a
        // changed value here is a real edit.
        const sameMeta = (k: "xFormat" | "xConversion" | "variableTypes" | "levelOrder") =>
          JSON.stringify(old?.[k] ?? null) === JSON.stringify(data[k] ?? null);
        if (
          same("rows") &&
          same("columns") &&
          same("excluded") &&
          same("cellBackgrounds") &&
          same("groups") &&
          same("replicates") &&
          same("rowGroups") &&
          sameMeta("xFormat") &&
          sameMeta("xConversion") &&
          sameMeta("variableTypes") &&
          sameMeta("levelOrder")
        )
          return;
        // Issue 33: the values a non-frozen child analysis ran on are
        // gone — drop its saved result with them, so the sheet (and
        // `titer_read_results`) re-run instead of serving pre-edit
        // numbers. Frozen analyses keep theirs by design, as do
        // orphaned ones (no parent table left to change).
        for (const child of Object.values(nodes)) {
          if (child.type === "analysis" && child.parentId === id && !child.frozen && child.cachedResult) {
            const next = { ...child };
            delete next.cachedResult;
            nodes[child.id] = next;
          }
        }
        for (const t of Object.values(nodes)) {
          if (t.transform?.from === id) {
            // A frozen table keeps its values, whatever its source does.
            if (t.frozen) continue;
            // A renamed control series keeps its name: without the remap the
            // transform looks the control up by its old name, finds nothing,
            // and blanks every % of control cell.
            const transform =
              t.transform.control !== undefined && action.move?.renamed?.[t.transform.control] !== undefined
                ? { ...t.transform, control: action.move.renamed[t.transform.control] }
                : t.transform;
            if (transform !== t.transform) nodes[t.id] = { ...t, transform };
            update(t.id, transformTable(data, t.tableType!, transform, t.data));
          }
        }
      };
      update(action.id, action.data);
      // Orphan the fits whose pinned column this edit deleted (follow-up 3):
      // their source is gone, so they keep their frozen results at the
      // project root instead of re-running on the column that moved into
      // their slot. The Issue-33 loop above skipped them — their parentId is
      // null now, so the frozen result the update dropped is restored from
      // the snapshot.
      if (doomedIds.size) {
        const deleted = action.move?.deleted ?? [];
        for (const [id, doomed] of doomedIds) {
          const n = nodes[id];
          if (!n) continue;
          const yColumn = (n.analysisParams as { yColumn?: number } | undefined)?.yColumn;
          const name = deleted.find((d) => d.index === (yColumn ?? -1) + 1)?.name ?? "";
          const frozen = frozenResults.get(id);
          nodes[id] = {
            ...n,
            parentId: null,
            orphaned: true,
            sourceTableName: doomed.sourceName,
            orphanedDataSet: name,
            ...(frozen != null ? { cachedResult: frozen } : {}),
          };
        }
      }
      const childOrder = doomedIds.size
        ? [...new Set([action.id, ...[...doomedIds.values()].map((d) => d.parentId)])].reduce(
            (order, parentId) => ({ ...order, [parentId]: (order[parentId] ?? []).filter((id) => !doomedIds.has(id)) }),
            { ...state.childOrder },
          )
        : state.childOrder;
      const rootOrder = doomedIds.size
        ? [...state.rootOrder.filter((id) => !doomedIds.has(id)), ...doomedIds.keys()]
        : state.rootOrder;
      return { ...state, nodes, childOrder, rootOrder, isDirty: true };
    }
    case "removeDataSet": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "table" || node.frozen || action.data === node.data) return state;
      // A table computed from this one as a percent of the removed set
      // keeps its values, which can be typed from then on — as when its
      // source table is deleted outright. Detach before the table update,
      // so the recompute doesn't blank the kept values first.
      let detached = state;
      const controlsGone = Object.values(state.nodes).some(
        (n) => n.transform?.from === action.id && n.transform.control === action.setName,
      );
      if (controlsGone) {
        const nodes = { ...state.nodes };
        for (const n of Object.values(nodes)) {
          if (n.transform?.from === action.id && n.transform.control === action.setName) {
            const { transform: _, ...rest } = n;
            nodes[n.id] = rest;
          }
        }
        detached = { ...state, nodes };
      }
      // One dispatch, one undo step: the table update (which follows the
      // table's other children) plus the orphaning below.
      // The updateTable below drops cachedResult from non-frozen child
      // analyses (Issue 33) — but an analysis orphaned by a dataset
      // removal keeps its frozen result (seq 309). Snapshot the
      // dependents' results first, restore them when orphaning.
      const frozenResults = new Map(
        dependentAnalyses(detached.nodes, action.id, action.setName)
          .filter((d) => d.cachedResult != null)
          .map((d) => [d.id, d.cachedResult] as const),
      );
      const after = applyAction(detached, {
        type: "updateTable",
        id: action.id,
        data: action.data,
        label: action.label,
      });
      const dependents = dependentAnalyses(after.nodes, action.id, action.setName);
      const orphanIds = new Set(dependents.map((d) => d.id));
      const nodes: Record<string, ProjectNode> = { ...after.nodes };
      for (const n of Object.values(nodes)) {
        if (orphanIds.has(n.id)) {
          // The analysis that ran on the removed set is orphaned — frozen
          // results, re-pointable (seq 242) — and moves to the project root,
          // like a deleted table's. Its frozen result survives the
          // updateTable invalidation above (seq 309).
          const frozen = frozenResults.get(n.id);
          nodes[n.id] = {
            ...n,
            parentId: null,
            orphaned: true,
            sourceTableName: node.name,
            orphanedDataSet: action.setName,
            ...(frozen != null ? { cachedResult: frozen } : {}),
          };
        } else if (
          n.type === "graph" &&
          n.parentId === action.id &&
          n.graphOptions?.sets?.includes(action.setName)
        ) {
          // A graph that plotted the set explicitly stops naming it; the
          // graph itself keeps drawing the sets that remain.
          const sets = n.graphOptions.sets.filter((s) => s !== action.setName);
          const graphOptions = { ...n.graphOptions };
          if (sets.length) graphOptions.sets = sets;
          else delete graphOptions.sets;
          nodes[n.id] = { ...n, graphOptions };
        }
      }
      const childOrder: Record<string, string[]> = { ...after.childOrder };
      if (orphanIds.size) {
        childOrder[action.id] = (childOrder[action.id] ?? []).filter((id) => !orphanIds.has(id));
      }
      const rootOrder = orphanIds.size
        ? [...after.rootOrder.filter((id) => !orphanIds.has(id)), ...dependents.map((d) => d.id)]
        : after.rootOrder;
      return { ...after, nodes, rootOrder, childOrder, isDirty: true };
    }
    case "convertTableToNested": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "table" || node.frozen || node.tableType !== "column" || action.data === node.data)
        return state;
      // A table computed from this one keeps its values, which can be typed
      // from then on — as when its source table is deleted outright. Detach
      // before the table update, so the recompute doesn't blank the kept
      // values first.
      let detached = state;
      if (Object.values(state.nodes).some((n) => n.transform?.from === action.id)) {
        const nodes = { ...state.nodes };
        for (const n of Object.values(nodes)) {
          if (n.transform?.from === action.id) {
            const { transform: _, ...rest } = n;
            nodes[n.id] = rest;
          }
        }
        detached = { ...state, nodes };
      }
      // One dispatch, one undo step: the table update (which follows the
      // table's other children) plus the orphaning below — then the type
      // flip, so the update funnel still sees the Column table it edits.
      // The updateTable below drops cachedResult from non-frozen child
      // analyses (Issue 33) — but an analysis orphaned by the conversion
      // keeps its result, frozen or not (seq 309's removeDataSet rule:
      // the column test it ran does not run on a nested table, so its
      // saved numbers are the record of what ran). Snapshot the
      // orphans' results first, restore them when orphaning.
      const orphanedResults = new Map(
        (detached.childOrder[action.id] ?? [])
          .map((id) => detached.nodes[id])
          .filter((n): n is ProjectNode => !!n && n.type === "analysis" && n.cachedResult != null)
          .map((n) => [n.id, n.cachedResult] as const),
      );
      const after = applyAction(detached, {
        type: "updateTable",
        id: action.id,
        data: action.data,
        label: action.label,
      });
      const nodes: Record<string, ProjectNode> = { ...after.nodes };
      const converted = nodes[action.id];
      if (converted) nodes[action.id] = { ...converted, tableType: "nested" };
      const newColumns = action.data.columns;
      // The column analyses ran a column test, which does not run on a
      // nested table — orphan them, frozen results, re-pointable (seq 242),
      // and move them to the project root, like a deleted table's.
      const orphanIds = new Set(
        (after.childOrder[action.id] ?? []).filter((id) => after.nodes[id]?.type === "analysis"),
      );
      for (const id of orphanIds) {
        const n = nodes[id];
        if (!n) continue;
        // The orphaned analysis keeps the result it ran on — frozen or
        // not — which the updateTable invalidation above dropped from
        // the live ones (Issue 33 remainder; same rule as removeDataSet).
        const kept = orphanedResults.get(id);
        nodes[id] = {
          ...n,
          parentId: null,
          orphaned: true,
          sourceTableName: node.name,
          ...(kept != null ? { cachedResult: kept } : {}),
        };
      }
      // A graph keeps drawing the converted table, but its sets named the
      // old datasets, which are gone — drop those names, as removeDataSet
      // drops the removed set; the graph redraws from the nested columns.
      for (const n of Object.values(nodes)) {
        if (n.type === "graph" && n.parentId === action.id && n.graphOptions) {
          const graphOptions = { ...n.graphOptions };
          if (graphOptions.sets) {
            const sets = graphOptions.sets.filter((s) => newColumns.includes(s));
            if (sets.length) graphOptions.sets = sets;
            else delete graphOptions.sets;
          }
          if (graphOptions.series) {
            const series = Object.fromEntries(
              Object.entries(graphOptions.series).filter(([k]) => newColumns.includes(k)),
            );
            if (Object.keys(series).length) graphOptions.series = series;
            else delete graphOptions.series;
          }
          nodes[n.id] = { ...n, graphOptions };
        }
      }
      const childOrder: Record<string, string[]> = { ...after.childOrder };
      if (orphanIds.size) {
        childOrder[action.id] = (childOrder[action.id] ?? []).filter((id) => !orphanIds.has(id));
      }
      const rootOrder = orphanIds.size
        ? [...after.rootOrder.filter((id) => !orphanIds.has(id)), ...orphanIds]
        : after.rootOrder;
      return { ...after, nodes, rootOrder, childOrder, isDirty: true };
    }
    case "updateGraph": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "graph") return state;
      // A member of a unify group edited: its changed style fields
      // propagate back to the rest of the group, in the same undo step.
      const nodes = propagateUnifyStyle(
        { ...state.nodes, [action.id]: { ...node, graphOptions: action.options } },
        action.id,
        node.graphOptions ?? action.options,
        action.options,
      );
      return { ...state, nodes, isDirty: true };
    }
    case "setGraphSources": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "graph") return state;
      const before = node.sourceTableIds ?? [];
      if (before.length === action.sourceTableIds.length && before.every((id, i) => id === action.sourceTableIds[i]))
        return state;
      const next = { ...node };
      if (action.sourceTableIds.length) next.sourceTableIds = [...action.sourceTableIds];
      else delete next.sourceTableIds;
      // A removed source's frozen snapshot goes with it (#17 remainder,
      // #20 remainder), so no stale data survives a save/load round-trip.
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: pruneFrozenSnapshots(next, action.sourceTableIds) },
        isDirty: true,
      };
    }
    case "stylePoints": {
      // The points of `keys` styled (or grown `by` pixels) in every graph of the table.
      const graphs = (state.childOrder[action.tableId] ?? []).filter((id) => state.nodes[id]?.type === "graph");
      if (!graphs.length || !action.keys.length) return state;
      const nodes = { ...state.nodes };
      for (const id of graphs) {
        const options = { ...DEFAULT_GRAPH_OPTIONS, ...nodes[id].graphOptions };
        const points = action.by
          ? growPoints(options.points, action.keys, action.by, options.pointSize)
          : stylePoints(options.points, action.keys, action.style);
        nodes[id] = { ...nodes[id], graphOptions: { ...options, points } };
      }
      return { ...state, nodes, isDirty: true };
    }
    case "setNotes": {
      const node = state.nodes[action.id];
      if (!node || (node.notes ?? "") === action.notes) return state;
      const { notes: _, ...rest } = node;
      const next = action.notes ? { ...rest, notes: action.notes } : rest;
      return { ...state, nodes: { ...state.nodes, [action.id]: next }, isDirty: true };
    }
    case "setTags": {
      const node = state.nodes[action.id];
      if (!node) return state;
      const { tags: _, ...rest } = node;
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: action.tags.length ? { ...rest, tags: action.tags } : rest },
        isDirty: true,
      };
    }
    case "updateGraphs": {
      // A graph deleted since the dialog opened is skipped, not fatal.
      const nodes = { ...state.nodes };
      const before: Record<string, GraphOptions> = {};
      let changed = false;
      for (const { id, options } of action.updates) {
        const node = nodes[id];
        if (!node || node.type !== "graph") continue;
        before[id] = node.graphOptions ?? options;
        nodes[id] = { ...node, graphOptions: options };
        changed = true;
      }
      if (!changed) return state; // nothing applied: no dirty flag, no undo step
      // A batch edit to a member of a unify group propagates that member's
      // changed style fields to the rest of its group — but never onto a
      // graph this same batch edited (its batch value wins).
      let out = nodes;
      const edited = new Set(action.updates.map((u) => u.id));
      for (const { id, options } of action.updates) {
        if (!before[id]) continue;
        out = propagateUnifyStyle(out, id, before[id], options, edited);
      }
      return { ...state, nodes: out, isDirty: true };
    }
    case "unifyGraphs": {
      const result = unifyGraphsPlan(
        state.nodes,
        action.sourceId,
        action.targetIds,
        action.groupId ? () => action.groupId! : undefined,
      );
      if ("error" in result) return state; // nothing unified: no dirty flag, no undo step
      const { updates, groupId, joined } = result.plan;
      const nodes = { ...state.nodes };
      let changed = false;
      for (const { id, options } of updates) {
        const node = nodes[id];
        if (!node || node.type !== "graph") continue;
        nodes[id] = { ...node, graphOptions: options, unifyGroup: groupId };
        changed = true;
      }
      // The source joins the group too, and so does a target that already
      // matched (it takes no options update but is linked from here on).
      for (const id of [action.sourceId, ...joined]) {
        const node = nodes[id];
        if (!node || node.type !== "graph" || node.unifyGroup === groupId) continue;
        nodes[id] = { ...node, unifyGroup: groupId };
        changed = true;
      }
      if (!changed) return state; // already unified: no dirty flag, no undo step
      return { ...state, nodes, isDirty: true };
    }
    case "updateInfoSheet": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "info") return state;
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: { ...node, info: action.info } },
        isDirty: true,
      };
    }
    case "updateFloatingNotes": {
      const node = state.nodes[action.id];
      if (!node) return state;
      // No notes left reads as no field, so an emptied sheet saves clean
      // and an older file still opens identical.
      const next = { ...node };
      if (action.notes.length) next.floatingNotes = action.notes;
      else delete next.floatingNotes;
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: next },
        isDirty: true,
      };
    }
    case "setHighlight": {
      const node = state.nodes[action.id];
      if (!node || node.highlight === (action.highlight ?? undefined)) return state;
      // No highlight reads as no field, so a cleared sheet saves clean
      // and an older file still opens identical.
      const next = { ...node };
      if (action.highlight) next.highlight = action.highlight;
      else delete next.highlight;
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: next },
        isDirty: true,
      };
    }
    case "setResultCellBackground": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "analysis") return state;
      const key = action.key;
      const current = node.resultCellBackgrounds?.[key];
      if (current === (action.color ?? undefined)) return state;
      const next = { ...node };
      const colors = { ...(node.resultCellBackgrounds ?? {}) };
      if (action.color) colors[key] = action.color;
      else delete colors[key];
      if (Object.keys(colors).length) next.resultCellBackgrounds = colors;
      else delete next.resultCellBackgrounds;
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: next },
        isDirty: true,
      };
    }
    case "updateFlowSampleCompensation": {
      // Seq 447: record the applied matrix on the sample node. A no-op
      // when the record already says the same thing (re-applying an
      // identical matrix must not mint an undo step).
      const node = state.nodes[action.id];
      if (!node || node.type !== "sample" || !node.flowSample) return state;
      const current = node.flowSample.compensation;
      if (
        current &&
        current.applied === action.compensation.applied &&
        current.source === action.compensation.source &&
        JSON.stringify(current.fluorochromes) === JSON.stringify(action.compensation.fluorochromes) &&
        JSON.stringify(current.spillover) === JSON.stringify(action.compensation.spillover)
      ) {
        return state;
      }
      return {
        ...state,
        nodes: {
          ...state.nodes,
          [action.id]: {
            ...node,
            flowSample: { ...node.flowSample, compensation: action.compensation },
          },
        },
        isDirty: true,
      };
    }
    case "updateFigure": {
      const node = state.nodes[action.id];
      if (!node || node.type !== "figure") return state;
      // A patch field set to undefined clears it (the figure title's style
      // emptied, the background cleared back to white) — it must not linger
      // as a dead key on the node (seq 375's rule, applied to figures).
      const next: ProjectNode = { ...node, ...action.patch };
      const patch = action.patch as unknown as Record<string, unknown>;
      const mutable = next as unknown as Record<string, unknown>;
      for (const k of Object.keys(patch)) if (patch[k] === undefined) delete mutable[k];
      return {
        ...state,
        nodes: { ...state.nodes, [action.id]: next },
        isDirty: true,
      };
    }
    case "applyScript": {
      // One run, one change: the engine's whole resulting project replaces
      // the content (an absent projectName clears the old one — a run
      // that drops it must not leave a stale copy behind). The saved
      // scripts are not script output: a run leaves them as they were.
      const next: ProjectState = {
        ...state,
        nodes: action.nodes,
        rootOrder: action.rootOrder,
        childOrder: action.childOrder,
        activeNodeId: action.activeNodeId,
        isDirty: true,
      };
      if (action.projectName) next.projectName = action.projectName;
      else delete next.projectName;
      return next;
    }
    case "setScripts": {
      if (JSON.stringify(state.scripts ?? []) === JSON.stringify(action.scripts)) return state;
      const next = { ...state, isDirty: true };
      if (action.scripts.length) next.scripts = action.scripts;
      else delete next.scripts;
      return next;
    }
    case "saveLayout": {
      const node = state.nodes[action.graphId];
      if (!node || node.type !== "graph" || !node.graphOptions) return state;
      const layouts = state.savedLayouts ?? [];
      if (layouts.some((l) => l.id === action.id)) return state;
      const layout: SavedLayout = {
        id: action.id,
        name: uniqueLayoutName(action.name, layouts),
        style: captureLayoutStyle(node.graphOptions),
      };
      return { ...state, savedLayouts: [...layouts, layout], isDirty: true };
    }
    case "applyLayout": {
      const layout = (state.savedLayouts ?? []).find((l) => l.id === action.layoutId);
      // Parity2 L6: a built-in id applies the factory layout (keeping the
      // target's axis labels) when no project layout carries that id.
      const builtIn = layout ? undefined : builtinLayoutById(action.layoutId);
      const node = state.nodes[action.graphId];
      if ((!layout && !builtIn) || !node || node.type !== "graph") return state;
      const options = builtIn
        ? applyBuiltInLayout(node.graphOptions ?? DEFAULT_GRAPH_OPTIONS, builtIn)
        : applyLayoutStyle(node.graphOptions ?? DEFAULT_GRAPH_OPTIONS, layout!.style);
      if (JSON.stringify(options) === JSON.stringify(node.graphOptions ?? {})) return state;
      // A unified graph's layout applies to its group too (Low #178):
      // the changed style keys propagate to the peers in this same undo
      // step, exactly as an updateGraph edit does — otherwise the group
      // silently stops sharing one style.
      const nodes = propagateUnifyStyle(
        { ...state.nodes, [action.graphId]: { ...node, graphOptions: options } },
        action.graphId,
        node.graphOptions ?? options,
        options,
      );
      return { ...state, nodes, isDirty: true };
    }
    case "renameLayout": {
      const name = action.name.trim();
      if (!name) return state;
      const layouts = state.savedLayouts ?? [];
      const layout = layouts.find((l) => l.id === action.layoutId);
      if (!layout || layout.name === name) return state;
      return {
        ...state,
        savedLayouts: layouts.map((l) => (l.id === action.layoutId ? { ...l, name } : l)),
        isDirty: true,
      };
    }
    case "updateLayout": {
      const node = state.nodes[action.graphId];
      if (!node || node.type !== "graph" || !node.graphOptions) return state;
      const layouts = state.savedLayouts ?? [];
      const layout = layouts.find((l) => l.id === action.layoutId);
      if (!layout) return state;
      const style = captureLayoutStyle(node.graphOptions);
      if (JSON.stringify(style) === JSON.stringify(layout.style)) return state;
      return {
        ...state,
        savedLayouts: layouts.map((l) => (l.id === action.layoutId ? { ...l, style } : l)),
        isDirty: true,
      };
    }
    case "deleteLayout": {
      const layouts = state.savedLayouts ?? [];
      if (!layouts.some((l) => l.id === action.layoutId)) return state;
      const next = { ...state, isDirty: true };
      const kept = layouts.filter((l) => l.id !== action.layoutId);
      if (kept.length) next.savedLayouts = kept;
      else delete next.savedLayouts;
      return next;
    }
    case "createFolder": {
      const folders = state.tableFolders ?? [];
      if (folders.some((f) => f.id === action.id)) return state;
      const folder: TableFolder = {
        id: action.id,
        name: uniqueFolderName(action.name, folders),
        color: action.color,
      };
      const table = action.tableId ? state.nodes[action.tableId] : undefined;
      const nodes =
        table && table.type === "table"
          ? { ...state.nodes, [table.id]: { ...table, folderId: folder.id } }
          : state.nodes;
      return { ...state, nodes, tableFolders: [...folders, folder], isDirty: true };
    }
    case "renameFolder": {
      const name = action.name.trim();
      if (!name) return state;
      const folders = state.tableFolders ?? [];
      const folder = folders.find((f) => f.id === action.folderId);
      if (!folder || folder.name === name) return state;
      // Folder names stay unique, as at creation.
      if (folders.some((f) => f.id !== action.folderId && f.name === name)) return state;
      return {
        ...state,
        tableFolders: folders.map((f) => (f.id === action.folderId ? { ...f, name } : f)),
        isDirty: true,
      };
    }
    case "setFolderColor": {
      const folders = state.tableFolders ?? [];
      const folder = folders.find((f) => f.id === action.folderId);
      if (!folder || folder.color === action.color) return state;
      return {
        ...state,
        tableFolders: folders.map((f) => (f.id === action.folderId ? { ...f, color: action.color } : f)),
        isDirty: true,
      };
    }
    case "setFolderCollapsed": {
      const folders = state.tableFolders ?? [];
      const folder = folders.find((f) => f.id === action.folderId);
      if (!folder) return state;
      const transientIds = state.transientUnfoldedFolderIds ?? [];
      if (action.transient) {
        // Sweep 159: transient unfold/fold touches only the display
        // set above — the persisted folders (and so every later save
        // and undo baseline) keep the folder folded.
        if (action.collapsed) {
          if (!transientIds.includes(action.folderId)) return state;
          return {
            ...state,
            transientUnfoldedFolderIds: transientIds.filter((id) => id !== action.folderId),
          };
        }
        if (folder.collapsed !== true || transientIds.includes(action.folderId)) return state;
        return { ...state, transientUnfoldedFolderIds: [...transientIds, action.folderId] };
      }
      // A manual toggle writes the persisted value and ends any
      // transient unfold of this folder (folding a transiently-open
      // folder just clears the display set; the file already says
      // folded, so that alone is neither dirty nor undoable — the
      // reducer wrapper keys on the folders reference changing).
      const cleared = transientIds.filter((id) => id !== action.folderId);
      if ((folder.collapsed === true) === action.collapsed) {
        if (cleared.length === transientIds.length) return state;
        return { ...state, transientUnfoldedFolderIds: cleared };
      }
      return {
        ...state,
        transientUnfoldedFolderIds: cleared,
        tableFolders: folders.map((f) =>
          f.id === action.folderId
            ? action.collapsed
              ? { ...f, collapsed: true }
              : { id: f.id, name: f.name, color: f.color }
            : f,
        ),
        isDirty: true,
      };
    }
    case "deleteFolder": {
      const folders = state.tableFolders ?? [];
      if (!folders.some((f) => f.id === action.folderId)) return state;
      // Deleting a folder keeps its tables: they return to ungrouped.
      const nodes = Object.fromEntries(
        Object.entries(state.nodes).map(([id, node]) => {
          if (node.folderId !== action.folderId) return [id, node];
          const next = { ...node };
          delete next.folderId;
          return [id, next];
        }),
      );
      const next = {
        ...state,
        nodes,
        isDirty: true,
        transientUnfoldedFolderIds: (state.transientUnfoldedFolderIds ?? []).filter(
          (id) => id !== action.folderId,
        ),
      };
      const kept = folders.filter((f) => f.id !== action.folderId);
      if (kept.length) next.tableFolders = kept;
      else delete next.tableFolders;
      return next;
    }
    case "setTableFolder": {
      const table = state.nodes[action.tableId];
      if (!table || table.type !== "table") return state;
      if (action.folderId !== null && !(state.tableFolders ?? []).some((f) => f.id === action.folderId))
        return state;
      if ((table.folderId ?? null) === action.folderId) return state;
      const next = { ...table };
      if (action.folderId) next.folderId = action.folderId;
      else delete next.folderId;
      return { ...state, nodes: { ...state.nodes, [table.id]: next }, isDirty: true };
    }
    case "openSelector":
      return { ...state, selector: action.selector };
    case "closeSelector":
      return { ...state, selector: null };
    case "setOpenError":
      // No-op drop, like a reorder that moved nothing: a repeated failure
      // (or a clear of an already-clear error) doesn't redraw or republish.
      if (state.openError === action.error) return state;
      return { ...state, openError: action.error };
    case "reorderRoot":
      if (arraysEqual(state.rootOrder, action.order)) return state; // no-op drop — don't dirty
      return { ...state, rootOrder: action.order, isDirty: true };
    case "reorderChildren":
      if (arraysEqual(state.childOrder[action.parentId] ?? [], action.order)) return state;
      return {
        ...state,
        childOrder: { ...state.childOrder, [action.parentId]: action.order },
        isDirty: true,
      };
    case "undo":
    case "redo": {
      const undo = action.type === "undo";
      const stack = undo ? state.past : state.future;
      const restored = stack.at(-1);
      if (!restored) return state;
      const current = {
        label: restored.label,
        content: {
          nodes: state.nodes,
          rootOrder: state.rootOrder,
          childOrder: state.childOrder,
          projectName: state.projectName,
          // Present even when unset: spreading a restored content without
          // the key would leave the scripts a change had added in place.
          scripts: state.scripts,
          savedLayouts: state.savedLayouts,
          tableFolders: state.tableFolders,
        },
      };
      const rest = stack.slice(0, -1);
      const history = undo
        ? { past: rest, future: [...state.future, current] }
        : { past: [...state.past, current], future: rest };
      // Stay on the item shown, unless the change being undone created it.
      const activeNodeId =
        state.activeNodeId && restored.content.nodes[state.activeNodeId]
          ? state.activeNodeId
          : (restored.content.rootOrder[0] ?? null);
      return {
        ...state,
        ...restored.content,
        ...history,
        activeNodeId,
        lastChange: null,
        // Seq 968: landing exactly on the saved content is clean —
        // undoing every change since the save drops the unsaved dot
        // and the close prompt; redoing away from it re-dirties.
        isDirty: !isSavedContent(restored.content, state.savedContent),
        // Sweep 159: the display unfold survives undo only for a
        // folder the restored content still holds.
        transientUnfoldedFolderIds: (state.transientUnfoldedFolderIds ?? []).filter((id) =>
          (restored.content.tableFolders ?? []).some((f) => f.id === id),
        ),
      };
    }
    case "load":
      return {
        nodes: action.nodes,
        rootOrder: action.rootOrder,
        childOrder: action.childOrder,
        activeNodeId: action.activeNodeId,
        recentNodeIds: action.activeNodeId ? [action.activeNodeId] : [],
        ...(action.projectName ? { projectName: action.projectName } : {}),
        ...(action.scripts?.length ? { scripts: action.scripts } : {}),
        ...(action.savedLayouts?.length ? { savedLayouts: action.savedLayouts } : {}),
        ...(action.tableFolders?.length ? { tableFolders: action.tableFolders } : {}),
        ...(action.fileUnknowns ? { fileUnknowns: action.fileUnknowns } : {}),
        ...(action.projectUnknowns ? { projectUnknowns: action.projectUnknowns } : {}),
        selector: null,
        filePath: action.filePath,
        isDirty: action.edited ?? false,
        // Seq 968: a clean load's content is the saved state; an
        // edited load (repaired / older file) has none at hand.
        savedContent: action.edited
          ? null
          : contentOf({
              nodes: action.nodes,
              rootOrder: action.rootOrder,
              childOrder: action.childOrder,
              projectName: action.projectName,
              scripts: action.scripts?.length ? action.scripts : undefined,
              savedLayouts: action.savedLayouts?.length ? action.savedLayouts : undefined,
              tableFolders: action.tableFolders?.length ? action.tableFolders : undefined,
            }),
        revision: state.revision, // bumped by the reducer wrapper (load is a MUTATING action)
        past: [],
        future: [],
        lastChange: null,
        // A file that loads clears the last opening's failure, if any.
        openError: null,
        // A fresh history carries no shortening notice either (L8).
        undoNotice: null,
      };
    case "markSaved": {
      // Clear the dirty flag only if nothing changed while the write was in
      // flight; otherwise the mid-save edit stays unsaved (and prompts on close).
      // A Save As rebases relative linked-image refs against the new
      // folder (seq 725 fix) — the written file carries the rebased
      // spellings (the save paths serialize them), so the live refs
      // follow; a mid-save edit's new ref, made against the old
      // folder, rebases with the rest and stays dirty by revision.
      // The stored path is the normalized spelling (`..` folded), the
      // folder the writer actually used. Undo/redo snapshots rebase
      // with the live nodes: a snapshot taken under the old folder
      // would otherwise resurrect a ref pointing into that folder
      // after Undo (labels and order unchanged).
      const filePath = action.filePath ? normalizePath(action.filePath) : action.filePath;
      const nodes = rebaseLinkedImageNodes(state.nodes, state.filePath, filePath);
      // Share the rebased identity with any history snapshot holding
      // the same nodes, so undoing back to the saved state still
      // compares identical after a Save As rebase (seq 968).
      const rebased = new Map([[state.nodes, nodes]]);
      const past = rebaseHistorySteps(state.past, state.filePath, filePath, rebased);
      const future = rebaseHistorySteps(state.future, state.filePath, filePath, rebased);
      const raced = state.revision !== action.savedRevision;
      return {
        ...state,
        nodes,
        filePath,
        past,
        future,
        isDirty: raced,
        // Seq 968: the written content is the saved state — unless an
        // edit raced the write, when the written content is no longer
        // at hand and undo conservatively stays dirty until next save.
        savedContent: raced ? null : contentOf({ ...state, nodes }),
      };
    }
    case "relocate": {
      // The file moved on disk (seq 297): the path changes and relative
      // linked-image refs rebase to keep naming the same files. The
      // revision is untouched — a move is not an edit — and unsaved
      // changes stay unsaved; a rebase that changed a ref marks the
      // project dirty, because the moved file still holds the old
      // spellings until the next save rewrites them. History snapshots
      // rebase with the live nodes, as markSaved does. The saved
      // content (seq 968) keeps the old spellings — that is what the
      // moved file holds — so undoing to a rebased snapshot stays
      // dirty until a save rewrites the refs.
      const filePath = normalizePath(action.filePath);
      const nodes = rebaseLinkedImageNodes(state.nodes, state.filePath, filePath);
      const past = rebaseHistorySteps(state.past, state.filePath, filePath);
      const future = rebaseHistorySteps(state.future, state.filePath, filePath);
      return {
        ...state,
        nodes,
        filePath,
        past,
        future,
        isDirty: state.isDirty || nodes !== state.nodes,
      };
    }
  }
}

// The changes Undo can take back. With undo, redo and load, they bump
// `revision`; a no-op (the same state back, e.g. a reorder that moved nothing) does not.
const UNDOABLE = new Set<Action["type"]>([
  "create",
  "applyWand",
  "batchAnalyses",
  "cloneGraph",
  "mergeProject",
  "rename",
  "remove",
  "duplicateFamily",
  "createTable",
  "createTableWithGraph",
  "duplicateNode",
  "setGraphFrozen",
  "addDrawingObject",
  "updateDrawingObject",
  "deleteDrawingObject",
  "arrangeDrawingObjects",  "addDrawingObjects", "setDrawingGuides", "setDrawingSnap",  "duplicate",

  "updateTable",
  "removeDataSet",
  "convertTableToNested",
  "updateGraph",
  "setGraphSources",
  "updateGraphs",
  "unifyGraphs",
  "updateInfoSheet",
  "updateFloatingNotes",  "stylePoints",

  "setNotes",
  "setTags",
  "setScripts",
  "saveLayout",
  "applyLayout",
  "renameLayout",
  "updateLayout",
  "deleteLayout",
  "createFolder",
  "renameFolder",
  "setFolderColor",
  "setFolderCollapsed",
  "deleteFolder",
  "setTableFolder",
  "setHighlight",
  "setResultCellBackground",
  "updateFlowSampleCompensation",
  "setFlowSampleTransform",
  "setFlowSampleGating",
  "updateFigure",
  "applyScript",
  "reorderRoot",
  "reorderChildren",
  "setAnalysisFrozen",
  "setTableFrozen",
  "setAnalysisParams",
  "repointAnalysis",
  "changeGraphType",
]);
const MUTATING = new Set<Action["type"]>([...UNDOABLE, "cacheAnalysisResult", "clearCachedAnalysisResult", "undo", "redo", "load"]);

/** What a change is called in the Edit menu ("Undo Rename"). */
function changeName(action: Action): string {
  switch (action.type) {
    case "create":
      return `New ${NODE_NAMES[action.node.type]}`;
    case "applyWand":
      return "Use Wand";
    case "batchAnalyses":
      return "Batch Analyze";
    case "cloneGraph":
      return "Clone Graph";
    case "mergeProject":
      return "Merge Project";
    case "rename":
      return "Rename";
    case "remove":
      return "Delete";
    case "setAnalysisFrozen":
      return action.frozen ? "Freeze Results" : "Unfreeze Results";
    case "setTableFrozen":
      return action.frozen ? "Freeze Table" : "Unfreeze Table";
    case "setAnalysisParams":
      return "Change Analysis Parameters";
    case "repointAnalysis":
      return "Re-point Analysis";
    case "changeGraphType":
      return "Change Graph Type";
    case "duplicateFamily":
      return "Duplicate Family";
    case "createTable":
      return "New Data Table";
    case "createTableWithGraph":
      return "New Data Table and Graph";
    case "duplicateNode":
      return "Duplicate Sheet";
    case "setGraphFrozen":
      return action.frozen
        ? action.kind === "figure"
          ? "Freeze Figure"
          : "Freeze Graph"
        : action.kind === "figure"
          ? "Unfreeze Figure"
          : "Unfreeze Graph";
    case "addDrawingObject":
      return "Add Drawing Object";
    case "updateDrawingObject":
      return "Drawing Change";
    case "deleteDrawingObject":
      return "Delete Drawing Object";
    case "arrangeDrawingObjects":
      return action.op === "group"
        ? "Group Objects"
        : action.op === "ungroup"
          ? "Ungroup Objects"
          : action.op === "duplicate"
            ? "Duplicate Objects"
            : action.op === "delete"
              ? "Delete Objects"
              : action.op === "lock"
                ? "Lock Objects"
                : action.op === "unlock"
                  ? "Unlock Objects"
                  : action.op.startsWith("align-")
                    ? "Align Objects"
                    : action.op.startsWith("distribute-")
                      ? "Distribute Objects"
                      : "Arrange Objects";
    case "addDrawingObjects":
      return "Paste Objects";
    case "setDrawingGuides":
      return "Ruler Guides";
    case "setDrawingSnap":
      return "Snap to Guides";
    case "duplicate":
      return "Duplicate";

    case "updateTable":
      return action.label;
    case "removeDataSet":
      return "Remove Data Set";
    case "convertTableToNested":
      return "Convert to Nested";
    case "updateGraph":
      return "Format Change";
    case "setGraphSources":
      return "Source Tables";    case "stylePoints":
      return "Point Style";

    case "setNotes":
      return "Notes";
    case "setTags":
      return "Tags";
    case "setScripts":
      return "Edit Scripts";
    case "saveLayout":
      return "Save Layout";
    case "applyLayout":
      return "Apply Layout";
    case "renameLayout":
      return "Rename Layout";
    case "updateLayout":
      return "Update Layout";
    case "deleteLayout":
      return "Delete Layout";
    case "createFolder":
      return "New Folder";
    case "renameFolder":
      return "Rename Folder";
    case "setFolderColor":
      return "Folder Color";
    case "setFolderCollapsed":
      return action.collapsed ? "Fold Folder" : "Unfold Folder";
    case "deleteFolder":
      return "Delete Folder";
    case "setTableFolder":
      return "Move to Folder";
    case "updateGraphs":
      return "Match Graphs";
    case "unifyGraphs":
      return "Unify Graphs";
    case "updateInfoSheet":
      return "Info Sheet Change";
    case "updateFloatingNotes":
      return "Note Change";
    case "setHighlight":
      return "Highlight Sheet";
    case "setResultCellBackground":
      return "Cell Background Color";
    case "updateFlowSampleCompensation":
      return "Apply Compensation";
    case "setFlowSampleTransform":
      return "Transform Flow Parameter";
    case "setFlowSampleGating":
      return "Edit Gating Tree";
    case "updateFigure":
      return "Figure Change";
    case "applyScript":
      return "Run Script";
    default:
      return "Move";
  }
}

/** The project's state machine: pure, so the tests (tests/checks.ts) drive it directly. */
/** A history stack with every snapshot's linked-image refs rebased from
 *  the old project folder to the new one (a project move). Labels and
 *  order are preserved; the stack itself is returned unchanged when no
 *  snapshot holds a ref the move changes. */
function rebaseHistorySteps(
  steps: Step[],
  oldProjectPath: string | null,
  newProjectPath: string | null,
  known?: Map<Record<string, ProjectNode>, Record<string, ProjectNode>>,
): Step[] {
  if (!oldProjectPath || !newProjectPath || oldProjectPath === newProjectPath) return steps;
  let next: Step[] | null = null;
  steps.forEach((step, i) => {
    // A snapshot holding nodes already rebased for the live state
    // reuses that exact result, keeping saved-state identity (seq 968).
    let nodes = known?.get(step.content.nodes);
    if (!nodes) {
      nodes = rebaseLinkedImageNodes(step.content.nodes, oldProjectPath, newProjectPath);
      known?.set(step.content.nodes, nodes);
    }
    if (nodes === step.content.nodes) return;
    next ??= [...steps];
    next[i] = { ...step, content: { ...step.content, nodes } };
  });
  return next ?? steps;
}

export function reducer(state: ProjectState, action: Action): ProjectState {
  const next = applyAction(state, action);
  if (next === state || !MUTATING.has(action.type)) return next;
  // Sweep 158/159: a folder toggle that leaves the persisted folders
  // untouched (a transient unfold, or manually folding a transiently
  // unfolded folder) is display state only — it must not bump the
  // revision or enter undo history.
  if (action.type === "setFolderCollapsed" && next.tableFolders === state.tableFolders) return next;
  const revision = state.revision + 1;
  if (!UNDOABLE.has(action.type)) {
    const result = { ...next, revision };
    // Undo/Redo/Load move versions between the stacks and the current
    // content: evict derived readings that left the keep window.
    if (action.type === "undo" || action.type === "redo" || action.type === "load")
      evictStaleTableCaches(state, result);
    return result;
  }

  const change =
    action.type === "updateGraph" || action.type === "setGraphSources"
      ? { key: `graph ${action.id}`, at: action.at }
      : action.type === "updateGraphs"
        ? { key: "graphs batch", at: action.at }
        : action.type === "updateInfoSheet"
          ? { key: `info ${action.id}`, at: action.at }
          : action.type === "updateFloatingNotes"
            ? { key: `notes ${action.id}`, at: action.at }
            : // The item's note, undoing a burst of typing together. Its key differs
              // from floating notes' (`notes <id>`), which are another feature.
              action.type === "setNotes"
              ? { key: `item-notes ${action.id}`, at: action.at }
              : action.type === "updateFigure"
                ? { key: `figure ${action.id}`, at: action.at }
                : null;
  const merged = change && state.lastChange?.key === change.key && change.at - state.lastChange.at < MERGE_MS;
  const before = {
    label: changeName(action),
    content: {
      nodes: state.nodes,
      rootOrder: state.rootOrder,
      childOrder: state.childOrder,
      projectName: state.projectName,
      // Present even when unset, as in the undo snapshot above: a step
      // whose content lacks the key can't undo a change that added scripts.
      scripts: state.scripts,
      savedLayouts: state.savedLayouts,
      tableFolders: state.tableFolders,
    },
  };
  const sliced = merged ? state.past : [...state.past, before].slice(-MAX_UNDO);
  const past = trimUndoPastBytes(trimUndoPast(sliced, [], next), [], next);
  // Say it when a memory budget shortened history (L8): silent
  // dropping made Undo quietly stop short of edits the user had made.
  // Sticky until the next load, which clears it with the stacks. Only
  // the cells/bytes budgets announce (sweep 128): count against the
  // post-MAX_UNDO slice, so the ordinary 100-step cap on a small
  // project does not raise a permanent "large data" warning.
  const dropped = sliced.length - past.length;
  const undoNotice =
    dropped > 0
      ? `Undo history shortened to ${past.length} step${past.length === 1 ? "" : "s"}: older steps were dropped to limit memory on large data, so Undo won't reach edits before that.`
      : (state.undoNotice ?? null);
  const result = {
    ...next,
    revision,
    past,
    future: [],
    lastChange: change,
    undoNotice,
  };
  evictStaleTableCaches(state, result);
  return result;
}

/** TITER-468: tabs within one window — VS Code-style workspaces.
 *
 * One window holds several projects, one per tab. Each tab owns a whole
 * `ProjectState` (its own nodes, undo history, selection, dirty flag and
 * file path), so switching tabs never loses a tab's state: the tab's state
 * sits untouched in the map while another tab is active. The project
 * reducer above is unchanged — it still takes one ProjectState and returns
 * one — and `tabsReducer` only decides WHICH tab's state an action lands
 * on (the active tab, unless the action names one). Everything that
 * consumes the project (the sidebar, the workspace, the dialogs, the
 * document actions, the MCP snapshot) keeps reading the active tab through
 * the same context, so no consumer changes. */
export { adjacentProjectTab, tabInfos, tabTitle, type ProjectTabInfo, type TabsAction, type TabsState };

export const { makeInitialTabsState, duplicateProjectTab, tabsReducer } = createTabsMachine({
  makeInitialState,
  reducer,
  uniqueNodeId,
  evictStateCaches: evictStateTableCaches,
});

/** What changes the project. These functions never change, so what only acts on the
 *  project (`useProjectActions`) doesn't redraw with it. */
interface ProjectActions {
  /** The project as it is now, for an action to look at (never to draw from). */
  get: () => ProjectState;
  /** A new table of `tableType`: of values, or of `summary`s. */
  createTable: (tableType: TableType, summary?: Summary) => void;
  /** A table of simulated values (plan 22): created with its data already
   *  filled, not from a type's defaults — the reducer's "create" names it
   *  among the tables ("Simulated data 1", "Simulated data 2"…). */
  createSimulatedTable: (tableType: TableType, data: TableData) => void;
  /** A table created with its data already filled (extract-and-rearrange's
   *  new table): `name` is the base the reducer numbers ("Extracted data 1",
   *  "Extracted data 2"… — root tables are numbered from 1). Returns the new
   *  table's id, so a caller can open graphs under it (a template apply). */
  createTableWithData: (tableType: TableType, data: TableData, name: string, releaseSource?: ProjectNode["releaseSource"], expectedProject?: ProjectState) => string;
  /** A table computed from `from`'s values (Transform or Normalize). */
  createTransformed: (from: string, transform: Omit<Transform, "from">) => void;
  createAnalysis: (parentId: string, analysisType: AnalysisType, analysisParams?: AnalysisParams) => string;
  /** Create a flow sample node from an imported FCS file (seq 443):
   *  the node id and the sample id are the same by convention, so the
   *  reference's `sampleId` is the node's id. Returns the node id. */
  createFlowSample: (ref: FlowSampleRef) => string;
  /** Record a compensation matrix on a flow sample node (seq 447): the
   *  matrix applied to its stored events + whether it is applied. The
   *  events themselves live in the store, never on this node. */
  updateFlowSampleCompensation: (sampleId: string, compensation: FlowCompensationRef) => void;
  /** Record a transform on a flow sample node (seq 448): the transform
   *  for the parameter replaces any earlier one for that parameter (one
   *  per parameter). The MCP transform job calls this after the store
   *  applies the transform, so the `.hlx` file records what ran. */
  updateFlowSampleTransforms: (sampleId: string, transform: FlowTransformRef) => void;
  /** Record a gating tree on a flow sample node (seq 450): the whole
   *  tree replaces the previous one. The MCP gate jobs call this after
   *  validating the new tree, so the `.hlx` file records what ran. */
  updateFlowSampleGating: (sampleId: string, gating: FlowGatingRef) => void;
  /** Create a population-stats table node from a computed stats table
   *  (seq 449): an ordinary Column table at the project root, naming the
   *  samples it summarizes. Returns the node id. */
  createFlowStatsTable: (table: TableData, name: string, sampleIds: readonly string[]) => string;
  /** A plugin analysis node on a table: named for the plugin analysis, and
   *  carrying its namespaced id + params instead of an `AnalysisType`. */
  createPluginAnalysis: (parentId: string, pluginId: string, pluginParams?: PluginParamValues) => string;
  /** `graphOptions` (plan 38, Apply Method): the cloned options of a method
   *  file's graph, with its analysis links remapped; omitted, the graph gets
   *  its defaults as today. `sourceTableIds` (#48): the extra tables the
   *  graph also plots. Returns the new node's id, so the caller can
   *  remap what links to it. */
  createGraph: (
    parentId: string,
    graphType: GraphType,
    graphOptions?: GraphOptions,
    sourceTableIds?: string[],
    /** Create-with-name (762 remainder): the node takes this name in the
     *  same undo step instead of a follow-up rename. A sibling node with
     *  the same name refuses loudly (the rename reducer's silent refusal
     *  would otherwise leave the caller's name unapplied). */
    name?: string,
  ) => string;
  /** A graph's extra source tables (#48), in order; empty clears them. */
  setGraphSources: (id: string, sourceTableIds: string[]) => void;
  /** Wand (plan 37): copies the example table's analyses + graphs onto the
   *  target tables as one undo step; returns the per-table report (created /
   *  skipped) for the dialog's summary. Throws when the example has nothing to copy. */
  applyWand: (exampleId: string, targetIds: string[], prefix: string) => WandReport;
  /** Batch analyze (seq 94 remainder): run one analysis definition on every
   *  matching target table as one undo step; returns the per-table report
   *  (created / skipped with reasons). Throws on invalid params. */
  batchRunAnalysis: (
    analysisType: AnalysisType,
    analysisParams: AnalysisParams,
    targetIds: string[],
    name?: string,
  ) => BatchReport;
  /** Run a saved workflow on the given inputs through the production
   *  host (seq 94 Phase 3): each step creates real nodes via these same
   *  actions. `exportFile` writes export steps' files; without it an
   *  export step fails in the report instead of writing nothing silently. */
  runWorkflow: (
    workflow: Workflow,
    inputs: TableData[],
    exportFile?: WorkflowHostDeps["exportFile"],
  ) => Promise<WorkflowRunReport>;
  /** Clones a graph with its data table and the analyses shown on it
   *  (src/lib/clone-graph.ts): one undoable step, opening on the clone.
   *  Returns the cloned graph's id; throws the plan's error when the
   *  graph (or its table) isn't there to clone. */
  cloneGraph: (graphId: string, options: CloneOptions) => string;
  duplicateGalleryGraphs: (ids: string[]) => ReturnType<typeof galleryBatchDuplicate>;
  /** Merges another project's sheets into this one (File ▸ Merge, seq
   *  180): `mergeProjects` (src/lib/project-merge.ts) built the merged
   *  content; this applies it as one undo step. */
  mergeProject: (doc: {
    nodes: Record<string, ProjectNode>;
    rootOrder: string[];
    childOrder: Record<string, string[]>;
    activeNodeId: string | null;
    tableFolders?: TableFolder[];
  }) => void;
  /** A figure at the project root; `graphIds` (in order) start as its panels.
   *  Returns the new figure's id. */
  createFigure: (graphIds?: string[]) => string;
  /** An info sheet at the project root, optionally linked to one table.
   *  Returns the new sheet's id. */
  createInfoSheet: (linkedTableId?: string | null) => string;
  /** Replaces an info sheet's constants, notes and table link. */
  updateInfoSheet: (id: string, info: InfoSheetData) => void;
  updateFigure: (
    id: string,
    patch: Partial<{
      panels: FigurePanel[];
      grid: FigureGrid;
      figureSize: FigureSize;
      labelStyle: FigureLabelStyle;
      figureTitle: string;
      figureTitleStyle: TextStyle;
      sharedLegend: SharedLegend;
      figureBackground: string;
      dpi: Resolution;
    }>,
  ) => void;
  /** Applies a Prism script run's whole resulting project, as one undo step. */
  applyScript: (doc: {
    nodes: Record<string, ProjectNode>;
    rootOrder: string[];
    childOrder: Record<string, string[]>;
    activeNodeId: string | null;
    projectName?: string;
  }) => void;
  setActiveNode: (id: string | null) => void;
  renameNode: (id: string, name: string) => void;
  /** A copy of an item, right after it; a table's with its analyses and graphs if `withChildren`. */
  duplicateNode: (id: string, withChildren?: boolean) => string;
  removeNode: (id: string) => void;
  /** Keeps a successful live run on its analysis node, so a frozen or
   *  orphaned sheet can show it. */
  cacheAnalysisResult: (id: string, result: AnalysisResult | PluginAnalysisResult) => void;
  /** Drops a run's cached result from its analysis node, so a cancelled
   *  run reads `not_computed` again (state_q16_cancel_job). */
  clearCachedAnalysisResult: (id: string) => void;
  /** Freeze (or unfreeze) a results sheet. Orphaned sheets can't freeze. */
  setAnalysisFrozen: (id: string, frozen: boolean) => void;
  /** Freeze (or unfreeze) a data table: frozen, it can't be edited. */
  setTableFrozen: (id: string, frozen: boolean) => void;
  /** Replace an analysis node's params (a rerun with overrides). `name`
   *  renames the node in the same undo step (Change Parameters Apply). */
  setAnalysisParams: (id: string, params: AnalysisParams, name?: string) => void;
  /** Move an orphaned analysis under a table that offers its test (seq 242). */
  repointAnalysis: (id: string, tableId: string) => void;
  /** Change a graph's type, keeping its title and size (seq 244). */
  changeGraphType: (id: string, graphType: GraphType, options?: GraphOptions) => void;
  /** Duplicates a data table together with its analyses and graphs (its family). */
  duplicateFamily: (id: string) => void;
  /** A new data table with its first graph, as one undo step (seq 232). */
  createTableWithGraph: (tableType: TableType) => void;
  /** Freeze (or unfreeze) a graph or a figure (seq 237): freezing
   *  snapshots the parent tables' data, so the sheet draws the snapshot
   *  while the live data keep changing. */
  setGraphFrozen: (id: string, kind: "graph" | "figure", frozen: boolean) => void;
  /** Paint (or clear) one results-table cell (seq 325): `key` is a
   *  `"section|row|col"` address, `color` one of Prism's 8 names or null. */
  setResultCellBackground: (id: string, key: string, color: CellBackgroundColor | null) => void;
  /** Add a text/drawing/picture object to a graph or figure sheet (seq 238). */
  addDrawingObject: (nodeId: string, object: DrawingObject) => void;
  /** Change one drawing object (its id and kind never change). */
  updateDrawingObject: (
    nodeId: string,
    objectId: string,
    patch: Partial<Omit<DrawingObject, "id" | "kind">>,
  ) => void;
  /** Delete one drawing object. */
  deleteDrawingObject: (nodeId: string, objectId: string) => void;
  /** Rearrange drawing objects: stacking order, copy, group/ungroup, delete. */
  arrangeDrawingObjects: (nodeId: string, op: ArrangeOp, objectIds: string[]) => void;
  /** Paste copied drawing objects onto a sheet in one step (seq 415). */
  addDrawingObjects: (nodeId: string, objects: DrawingObject[]) => void;
  /** Set a sheet's ruler guides (seq 420); undefined clears them. */
  setDrawingGuides: (nodeId: string, guides: DrawingGuides | undefined) => void;
  /** Turn a sheet's snap-to-guides/objects on or off (seq 420). */
  setDrawingSnap: (nodeId: string, snap: boolean) => void;
  /** `label` names the edit for Undo ("Paste"); `move`: the columns or groups it renamed
   *  and the rows it moved, which the table's analyses and graphs then follow. */
  updateTable: (id: string, data: TableData, label: string, move?: TableMove) => void;
  updateTableInTab: (tabId: string, id: string, data: TableData, label: string) => void;
  /** createTableWithData aimed at one named tab (sweep 131): an async
   *  completion (batch-analyze's collected results) lands in the tab it
   *  started in, even if another tab is active when it finishes.
   *  Throws when that tab has closed, so the caller can say so instead
   *  of the table landing in whatever tab is active. */
  createTableWithDataInTab: (tabId: string, tableType: TableType, data: TableData, name: string) => string;
  /** Remove one data set from a table (seq 309): `data` is the table after
   *  the removal, `setName` the removed set — the analyses that ran on it
   *  become orphaned, in the same undo step. */
  removeDataSet: (id: string, data: TableData, setName: string, label: string) => void;
  /** Rebuild a Column table as Nested (seq 450): each dataset becomes a
   *  group, its rows splitting into `spec`'s subgroups in order. The
   *  table's column analyses orphan, in the same undo step. Throws a
   *  plain-language error when the table is not a Column table, is frozen,
   *  or the rows don't tile into the subgroups. */
  convertTableToNested: (id: string, spec: ConvertToNestedSpec) => void;
  /** Rebuild an imported Prism nested table as Nested (seq 305): the
   *  Column table's "Group_1" subcolumns regroup into their groups, the
   *  rows becoming the replicates. The table's column analyses orphan, in
   *  the same undo step. Throws a plain-language error when the table is
   *  not a Column table, is frozen, or isn't shaped like an imported
   *  nested table. */
  convertNestedImportToNested: (id: string) => void;
  updateGraph: (id: string, options: GraphOptions) => void;
  /** Styles the points of `keys` (or grows them `by` pixels) in every graph of table `tableId`. */
  stylePoints: (tableId: string, keys: string[], style: PointStyle | null, by?: number) => void;
  /** An item's note (empty: none). */
  setNotes: (id: string, notes: string) => void;
  /** An item's tags (none: no tag). */
  setTags: (id: string, tags: TagColor[]) => void;
  /** Replace the project's saved scripts (seq 228). Undoable. */
  setScripts: (scripts: ProjectScript[]) => void;
  /** Save a graph's style as a named layout in this project (seq 459). Undoable.
   *  Returns the new layout's id (seq 634: the MCP tool reports it). */
  saveLayout: (graphId: string, name: string) => string;
  /** Apply a saved layout to a graph (seq 459). Undoable. */
  applyLayout: (layoutId: string, graphId: string) => void;
  /** Rename a saved layout (seq 459). Undoable. */
  renameLayout: (layoutId: string, name: string) => void;
  /** Re-capture a saved layout from a graph's current style (seq 459). Undoable. */
  updateLayout: (layoutId: string, graphId: string) => void;
  /** Delete a saved layout (seq 459): the graphs that used it keep their style. Undoable. */
  deleteLayout: (layoutId: string) => void;
  /** Create a table folder (seq 954), optionally with a table in it.
   *  Returns the new folder's id. Undoable. */
  createFolder: (name: string, color: SheetHighlight, tableId?: string) => string;
  renameFolder: (folderId: string, name: string) => void;
  setFolderColor: (folderId: string, color: SheetHighlight) => void;
  setFolderCollapsed: (folderId: string, collapsed: boolean, transient?: boolean) => void;
  /** Delete a folder (seq 954): its tables stay, ungrouped. Undoable. */
  deleteFolder: (folderId: string) => void;
  /** Move a table into a folder, or out of any folder (null). Undoable. */
  setTableFolder: (tableId: string, folderId: string | null) => void;
  /** Batch Magic: several graphs' options at once, in one undo step. */
  updateGraphs: (updates: { id: string; options: GraphOptions }[]) => void;
  /** Unify (seq 458): `targetIds` take `sourceId`'s style and join its
   *  unify group, in one undo step. A target nothing maps to is left
   *  alone with its reason. `groupId` (seq 633) pins the new group's id
   *  when the caller already planned it. */
  unifyGraphs: (sourceId: string, targetIds: string[], groupId?: string) => void;
  /** Replaces a sheet's floating notes (an empty list clears them). */
  updateFloatingNotes: (id: string, notes: FloatingNote[]) => void;
  /** Highlights a sheet in the Navigator (null clears it). Undoable. */
  setSheetHighlight: (id: string, highlight: SheetHighlight | null) => void;
  openSelector: (selector: Selector) => void;
  closeSelector: () => void;
  /** Records that this window's file failed to open (or clears the record):
   *  the MCP server reads it from the snapshot. Not an edit — no revision
   *  bump, no dirty flag, no undo step. */
  setOpenError: (error: string | null) => void;
  reorderTables: (order: string[]) => void;
  reorderChildren: (parentId: string, order: string[]) => void;
  undo: () => void;
  redo: () => void;
  loadProject: (payload: {
    nodes: Record<string, ProjectNode>;
    rootOrder: string[];
    childOrder: Record<string, string[]>;
    activeNodeId: string | null;
    projectName?: string;
    scripts?: ProjectScript[];
    savedLayouts?: SavedLayout[];
    tableFolders?: TableFolder[];
    fileUnknowns?: Record<string, unknown>;
    projectUnknowns?: Record<string, unknown>;
    /** null: a project not saved anywhere yet (the sample project). */
    filePath: string | null;
    /** Changed as it was read: it opens edited, so saving keeps it as it is now. */
    edited?: boolean;
  }) => void;
  markProjectSaved: (filePath: string | null, savedRevision: number) => void;
  /** The file moved on disk (seq 297): point the project at its new path,
   *  keeping the dirty flag and the revision as they are. */
  relocateProject: (filePath: string, tabId: string) => void;
  // --- TITER-468: tabs within one window ----------------------------------
  /** The active tab's project, by id (for a background save of an inactive
   *  tab, and for the tab bar's close handling). */
  getTabState: (tabId: string) => ProjectState | undefined;
  /** Every tab's id + title + path + dirty flag, in tab-bar order. */
  getTabEntries: () => ProjectTabInfo[];
  /** Open a blank or duplicate tab and make it active. Returns the new tab's id, so a
   *  load can be aimed at it before the next render. */
  openTab: (duplicate?: boolean) => string;
  /** Close a tab unconditionally (the caller asks about unsaved changes
   *  first). Closing the last tab leaves a fresh blank tab. */
  closeTab: (tabId: string) => void;
  /** Make a tab active. */
  activateTab: (tabId: string) => void;
  /** Move a tab to `toIndex` in the tab order (clamped). */
  moveTab: (tabId: string, toIndex: number) => void;
  /** Load a project into one named tab (a file opened while another tab is
   *  active) instead of the active tab. Same payload as loadProject. */
  loadProjectIntoTab: (tabId: string, payload: Parameters<ProjectActions["loadProject"]>[0]) => void;
  /** Mark one named tab saved (a background save of an inactive tab). */
  markTabSaved: (tabId: string, filePath: string | null, savedRevision: number) => void;
}

interface ProjectContextValue extends ProjectActions {
  nodes: Record<string, ProjectNode>;
  /** The tables, in sidebar order. */
  rootOrder: string[];
  /** Each table's analyses and graphs, in sidebar order. */
  childOrder: Record<string, string[]>;
  activeNodeId: string | null;
  /** The sheets visited, oldest first (seq 240) — Previous Sheet walks back through it. */
  recentNodeIds: string[];
  activeNode: ProjectNode | null;
  activeTableId: string | null;
  /** The script-set project name (v2 item 6). */
  projectName?: string;
  /** The project's saved Prism scripts (seq 228). */
  scripts?: ProjectScript[];
  /** The project's saved graph layouts (seq 459, surfaced seq 634). */
  savedLayouts?: SavedLayout[];
  /** The project's table folders (seq 954). */
  tableFolders?: TableFolder[];
  selector: ProjectState["selector"];
  filePath: string | null;
  isDirty: boolean;
  /** Monotonic content-revision counter, bumped on every mutating action.
   *  The autosave engine (src/store/use-document.ts) subscribes to it to
   *  restart its debounce timer on every edit. */
  revision: number;
  /** What Undo and Redo would take back or replay ("Paste"), if anything. */
  undoName?: string;
  redoName?: string;
  /** Why undo history is shorter than the edits made (L8), or null. */
  undoNotice?: string | null;
  /** TITER-468: the window's tabs, in tab-bar order (title, path, dirty). */
  tabs: ProjectTabInfo[];
  /** TITER-468: the active tab's id. */
  activeTabId: string;
}

/** An item as the sidebar shows it. */
export type OutlineNode = Pick<ProjectNode, "id" | "type" | "name" | "parentId" | "folderId" | "highlight" | "tags" | "frozen"> & {
  /** A graph's: what it draws. */
  glyph?: GraphGlyph;
};
/** What the sidebar shows: the tables in order, each with its analyses and graphs,
 *  then the flow samples in order, each with its flow graphs, then the info sheets,
 *  then the figures (project-root items, since a figure may span tables), then the
 *  orphaned analyses (their tables deleted — they live at the project root too). */
interface Outline {
  /** The table folders (seq 954), in creation order. */
  folders: TableFolder[];
  tables: (OutlineNode & { children: OutlineNode[] })[];
  samples: (OutlineNode & { children: OutlineNode[] })[];
  infos: OutlineNode[];
  figures: OutlineNode[];
  orphaned: OutlineNode[];
  activeNodeId: string | null;
}

const outlineNode = ({ id, type, name, parentId, folderId, highlight, tags, frozen, graphType, graphOptions }: ProjectNode): OutlineNode => ({
  id,
  type,
  name,
  parentId,
  folderId,
  highlight,
  tags,
  frozen,
  glyph: graphType && graphGlyph(graphType, graphOptions),
});

/** A table's analyses and graphs, in sidebar order. */
const childrenOf = ({ nodes, childOrder }: ProjectState, tableId: string) =>
  (childOrder[tableId] ?? []).flatMap((id) => (nodes[id] ? [nodes[id]] : []));

const ProjectContext = React.createContext<ProjectContextValue | null>(null);
const ActionsContext = React.createContext<ProjectActions | null>(null);
const OutlineContext = React.createContext<Outline | null>(null);

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  // TITER-468: the window holds a tab per project. `tabs` is the whole
  // tab state; `state` below is the ACTIVE tab's project, so everything
  // downstream (the outline, the context value, the document actions)
  // keeps reading one project exactly as before.
  const [tabs, rawDispatch] = React.useReducer(tabsReducer, undefined, makeInitialTabsState);
  const state = tabs.tabs[tabs.activeId];
  const latest = React.useRef(tabs);
  // Anonymous usage telemetry (Plane 10, Lane B): every dispatch is
  // observed BEFORE it lands, against the pre-dispatch tab state, so
  // the counted facts (a completed analysis, a created graph/table)
  // reflect what the user did — undo/redo replays dispatch undo/redo
  // actions, which the observer ignores. The observer is fail-silent
  // and consent-gated (default off); a telemetry failure can never
  // block the dispatch below.
  const dispatch = (action: Action | TabsAction) => {
    try {
      observeTelemetryDispatch(action, latest.current);
    } catch {
      // Observation is best-effort; dispatch always proceeds.
    }
    rawDispatch(action);
  };
  React.useLayoutEffect(() => {
    latest.current = tabs;
  });
  /** The active tab's project right now (for actions that read the store
   *  without waiting for the next render). */
  const activeNow = () => {
    const t = latest.current;
    return t.tabs[t.activeId];
  };

  // Seq 756: publish the open-project identity (the active tab's file
  // path, "untitled" before any save — the same identity the plugin
  // host router stamps as project_id) for non-React launch sites: the
  // marketplace store binds each plugin session to it at launch so
  // the IPC guard can deny calls naming a foreign project. Cleared on
  // unmount so a torn-down tree never leaves a stale binding source.
  React.useEffect(() => {
    setOpenProjectIdProvider(() => activeNow().filePath ?? "untitled");
    return () => setOpenProjectIdProvider(undefined);
  }, []);

  const actions = React.useMemo<ProjectActions>(() => {
    const createTableWithData = (tableType: TableType, data: TableData, name: string, releaseSource?: ProjectNode["releaseSource"], expectedProject?: ProjectState) => {
      const id = genId("table");
      dispatch(createTableOperation(id, tableType, data, name, releaseSource, expectedProject));
      return id;
    };
    // Tab-bound builders shared by the active-tab actions and runWorkflow:
    // a workflow run captures its originating tab and routes every host
    // read and write there, so activating another tab during an awaited
    // step can't send later writes into the wrong project. `read` sees the
    // one tab's state; `send` applies one project action to that same tab.
    const createGraphIn =
      (read: () => ProjectState, send: (action: Action) => void): ProjectActions["createGraph"] =>
      (parentId, graphType, graphOptions, sourceTableIds, name) => {
        // Create-with-name (762): refuse a sibling-name collision BEFORE
        // creating anything, so the caller hears about it instead of
        // getting a silently misnamed graph.
        if (name !== undefined) {
          const taken = Object.values(read().nodes).some(
            (n) => (n.parentId ?? null) === (parentId ?? null) && n.name === name,
          );
          if (taken) throw new Error(`“${name}” is already used by another node under the same parent — pick a different name.`);
        }
        // A new graph inherits its table's error format: an SD-formatted
        // table's graphs default to SD error bars (a table with no format
        // recorded reads as SEM, the default, as before).
        const parent = read().nodes[parentId];
        // Autocomplete titles (seq 225 remainder L5): a new graph's title
        // is suggested from its source table, unless the caller set one.
        let options =
          graphOptions ??
          (loadAutocompleteTitles() && parent
            ? { ...newGraphOptions(graphType, parent?.data?.errorFormat), title: parent.name }
            : newGraphOptions(graphType, parent?.data?.errorFormat));
        // FlowJo (seq 450): a flow graph made from its sample starts
        // plotted — the sample named, FSC-A × SSC-A picked when the
        // sample has them (Dec 18 QA; never Time by default) — so the
        // new graph draws at once instead of empty axes. Only the missing
        // picks fill in; a caller that named them keeps theirs.
        if (graphType.startsWith("flow-") && parent?.type === "sample") {
          const params = readFlowSample(parent.flowSample)?.parameters.map((p) => p.name) ?? [];
          const defaults = defaultFlowParams(params);
          // The autocomplete title is the sample's name; a flow plot's
          // title names its parameter pair ("PE-A vs FITC-A") and must
          // follow the pickers, so the suggested title does not stick.
          // A caller-set title is the user's and stays.
          if (!graphOptions && options.title === parent.name) {
            // Empty title = the builder's parameter-pair title, which
            // follows the pickers (flow-plots withAxes).
            options = { ...options, title: "" };
          }
          options = {
            ...options,
            flowSampleId: options.flowSampleId ?? parent.id,
            flowXParam: options.flowXParam ?? defaults.x,
            ...(graphType === "flow-histogram"
              ? {}
              : { flowYParam: options.flowYParam ?? defaults.y }),
          };
        }
        const id = genId("graph");
        send({
          type: "create",
          node: {
            id,
            type: "graph",
            name: name ?? GRAPHS[graphType].label,
            parentId,
            graphType,
            graphOptions: options,
            ...(sourceTableIds?.length ? { sourceTableIds: [...sourceTableIds] } : {}),
          },
        });
        return id;
      };
    const createFigureIn =
      (read: () => ProjectState, send: (action: Action) => void): ProjectActions["createFigure"] =>
      (graphIds = []) => {
        const names: Record<string, string> = {};
        for (const id of graphIds) {
          const graph = read().nodes[id];
          if (graph) names[id] = graph.name;
        }
        const { panels, grid } = newFigurePanels(graphIds, names);
        const id = genId("figure");
        send({
          type: "create",
          node: {
            id,
            type: "figure",
            name: "Figure",
            parentId: null,
            panels,
            grid,
            figureSize: { ...DEFAULT_FIGURE_SIZE },
            labelStyle: { ...DEFAULT_LABEL_STYLE },
            figureTitle: "",
            sharedLegend: "none",
            dpi: DEFAULT_FIGURE_DPI,
          },
        });
        return id;
      };
    // `self` so an action can compose sibling actions (runWorkflow's host
    // delegates to them) — every method runs after construction.
    const self: ProjectActions = {
      get: () => activeNow(),
      createTable: (tableType, summary) =>
        dispatch({
          type: "createTable",
          id: genId("table"),
          tableType,
          ...(summary !== undefined ? { summary } : {}),
        }),
      createTableWithData,
      createSimulatedTable: (tableType, data) => createTableWithData(tableType, data, "Simulated data"),
      createTransformed: (from, how) => {
        const source = activeNow().nodes[from];
        if (!source?.data || !source.tableType) return;
        const transform = { from, ...how };
        dispatch({
          type: "create",
          node: {
            id: genId("table"),
            type: "table",
            name: `${source.name}, ${TRANSFORM_NAMES[how.kind]}`,
            parentId: null,
            tableType: source.tableType,
            data: transformTable(source.data, source.tableType, transform),
            transform,
          },
        });
      },
      // Named for the test it runs, as in Prism.
      createAnalysis: (parentId, analysisType, analysisParams) => {
        const id = genId("analysis");
        dispatch({
          type: "create",
          node: {
            id,
            type: "analysis",
            name: analysisTitle(analysisType, analysisParams),
            parentId,
            analysisType,
            analysisParams,
          },
        });
        return id;
      },
      // A flow sample node from an imported FCS file (seq 443): the node
      // id and the sample id are the same by convention (seq 441), so the
      // reference's sampleId is the node's id. The events live in the
      // Rust store, never on this node.
      // #139: never reuse a taken id — two stems with the same basename
      // (or an explicit sample_id already in the project) must get a
      // fresh id before anything mutates `nodes`/`rootOrder`, so the
      // second sample is a real second node instead of a silent no-op
      // that still returned the colliding id. The MCP layer rejects an
      // explicit duplicate first (TITER-607); this is the store's own
      // backstop for direct callers and races.
      createFlowSample: (ref) => {
        const id = uniqueNodeId(ref.sampleId, activeNow().nodes);
        dispatch({
          type: "create",
          node: createSampleNode(id, ref.name, ref),
        });
        return id;
      },
      // Compensation applied to a sample (seq 447): record the matrix +
      // applied flag on the sample node.
      updateFlowSampleCompensation: (sampleId, compensation) => {
        dispatch({ type: "updateFlowSampleCompensation", id: sampleId, compensation, at: Date.now() });
      },
      // Record a transform on a flow sample node (seq 448): one undo
      // step, replacing any earlier transform for that parameter.
      updateFlowSampleTransforms: (sampleId, transform) => {
        dispatch({ type: "setFlowSampleTransform", id: sampleId, transform });
      },
      // Record a gating tree on a flow sample node (seq 450): one undo
      // step, replacing the previous tree wholesale.
      updateFlowSampleGating: (sampleId, gating) => {
        dispatch({ type: "setFlowSampleGating", id: sampleId, gating });
      },
      // A population-stats table from seq 449: an ordinary Column table
      // at the project root, naming the samples it summarizes — the same
      // bridge node the summary lane builds (src/flow/summary.ts).
      createFlowStatsTable: (table, name, sampleIds) => {
        const id = genId("table");
        dispatch({
          type: "create",
          node: createSummaryTableNode(id, name, table, sampleIds),
        });
        return id;
      },
      // Named for the plugin analysis it runs (an unregistered plugin
      // keeps its id as the name until it is re-enabled).
      createPluginAnalysis: (parentId, pluginId, pluginParams) => {
        const id = genId("analysis");
        dispatch({
          type: "create",
          node: {
            id,
            type: "analysis",
            name: resolveAnalysis(pluginId)?.label ?? pluginId,
            parentId,
            pluginAnalysisId: pluginId,
            pluginAnalysisParams: pluginParams,
          },
        });
        return id;
      },
      createGraph: createGraphIn(activeNow, dispatch),
      setGraphSources: (id, sourceTableIds) =>
        dispatch({ type: "setGraphSources", id, sourceTableIds, at: Date.now() }),
      applyWand: (exampleId, targetIds, prefix) => {
        const s = activeNow();
        const result = planWand({ nodes: s.nodes, childOrder: s.childOrder }, exampleId, targetIds, prefix);
        dispatch({
          type: "applyWand",
          nodes: result.nodes,
          childOrder: result.childOrder,
          activeNodeId: result.firstCreatedId ?? s.activeNodeId,
        });
        return result.report;
      },
      batchRunAnalysis: (analysisType, analysisParams, targetIds, name) => {
        const s = activeNow();
        const result = planBatchAnalysis(
          { nodes: s.nodes, childOrder: s.childOrder },
          analysisType,
          analysisParams,
          targetIds,
          name,
          () => genId("analysis"),
        );
        // Sweep 129 L4: a batch that created nothing (every target
        // skipped) is not an edit — no dirty flag, no undo step.
        if (result.report.created.length) {
          dispatch({
            type: "batchAnalyses",
            nodes: result.nodes,
            childOrder: result.childOrder,
            activeNodeId: result.firstCreatedId ?? s.activeNodeId,
          });
        }
        return result.report;
      },
      runWorkflow: (workflow, inputs, exportFile) => {
        // The originating tab is captured when the run starts: host
        // callbacks fire across awaits (an analysis runs in between), and
        // the user may activate another tab meanwhile. Every read and
        // write below is routed to the origin tab, never the active one —
        // a graph written into the wrong tab would reference a parent that
        // exists only in the origin. If the origin tab closes mid-run,
        // writes throw (the engine fails the step and stops writing
        // anywhere) instead of landing in whatever tab is active then.
        const originTabId = latest.current.activeId;
        const originState = (): ProjectState => {
          const tab = latest.current.tabs[originTabId];
          if (!tab) throw new Error("The tab this workflow started in has closed, so the run was stopped — nothing more was written.");
          return tab;
        };
        const sendToOrigin = (action: Action): void => {
          originState();
          dispatch({ type: "applyToTab", tabId: originTabId, action });
        };
        return runWorkflowEngine(
          workflow,
          createProductionWorkflowHost({
            context: workflowContext(operationContext("ui", () => ({ projectId: originTabId, revision: originState().revision }),
              workflow.id, ["read-table", "create-table", "run-analysis", "write-analysis", "update-table", "create-graph", "create-figure", "export"])),
            getSheets: () => infoSheetsOf(originState().nodes, originState().rootOrder),
            createTableWithData: (tableType, data, name) => {
              const id = genId("table");
              sendToOrigin(createTableOperation(id, tableType, data, name));
              return id;
            },
            getNode: (id) => latest.current.tabs[originTabId]?.nodes[id],
            updateTable: (id, data, label) => sendToOrigin({ type: "updateTable", id, data, label }),
            createAnalysis: (parentId, analysisType, analysisParams) => {
              const id = genId("analysis");
              sendToOrigin({
                type: "create",
                node: {
                  id,
                  type: "analysis",
                  name: analysisTitle(analysisType, analysisParams),
                  parentId,
                  analysisType,
                  analysisParams,
                },
              });
              return id;
            },
            renameNode: (id, name) => sendToOrigin({ type: "rename", id, name }),
            createGraph: createGraphIn(originState, sendToOrigin),
            createFigure: createFigureIn(originState, sendToOrigin),
            updateFigure: (id, patch) => sendToOrigin({ type: "updateFigure", id, patch, at: Date.now() }),
            exportFile,
          }),
          { inputs },
        );
      },
      duplicateGalleryGraphs: (ids) => {
        const result = galleryBatchDuplicate(activeNow(), ids);
        if ("plan" in result) dispatch({ type: "cloneGraph", plan: result.plan });
        return result;
      },
      cloneGraph: (graphId, options) => {
        const planned = cloneGraphPlan(activeNow(), graphId, options);
        if (!("plan" in planned)) throw new Error(planned.error);
        dispatch({ type: "cloneGraph", plan: planned.plan });
        return planned.plan.activeNodeId;
      },
      mergeProject: (doc) => dispatch({ type: "mergeProject", ...doc }),
      createFigure: createFigureIn(activeNow, dispatch),
      createInfoSheet: (linkedTableId = null) => {
        const id = genId("info");
        dispatch({
          type: "create",
          node: {
            id,
            type: "info",
            name: "Info Sheet",
            parentId: null,
            info: { ...newInfoSheetData(), linkedTableId },
          },
        });
        return id;
      },
      updateInfoSheet: (id, info) => dispatch({ type: "updateInfoSheet", id, info, at: Date.now() }),
      updateFigure: (id, patch) => dispatch({ type: "updateFigure", id, patch, at: Date.now() }),
      applyScript: (doc) => dispatch({ type: "applyScript", ...doc }),
      setActiveNode: (id) => dispatch({ type: "setActive", id }),
      renameNode: (id, name) => dispatch({ type: "rename", id, name }),
      removeNode: (id) => dispatch({ type: "remove", id }),
      cacheAnalysisResult: (id, result) => dispatch({ type: "cacheAnalysisResult", id, result }),
      clearCachedAnalysisResult: (id) => dispatch({ type: "clearCachedAnalysisResult", id }),
      setAnalysisFrozen: (id, frozen) => dispatch({ type: "setAnalysisFrozen", id, frozen }),
      setTableFrozen: (id, frozen) => dispatch({ type: "setTableFrozen", id, frozen }),
      setAnalysisParams: (id, params, name?) =>
        dispatch({ type: "setAnalysisParams", id, params, ...(name !== undefined ? { name } : {}) }),
      repointAnalysis: (id, tableId) => dispatch({ type: "repointAnalysis", id, tableId }),
      changeGraphType: (id, graphType, options) =>
        dispatch({ type: "changeGraphType", id, graphType, ...(options ? { options } : {}) }),
      duplicateFamily: (id) => dispatch({ type: "duplicateFamily", id }),
      createTableWithGraph: (tableType) => dispatch({ type: "createTableWithGraph", tableType }),
      duplicateNode: (id, withChildren) => {
        const { nodes, childOrder } = activeNow();
        const copied = [id, ...(withChildren ? (childOrder[id] ?? []) : [])].filter((c) => nodes[c]);
        const copies = Object.fromEntries(copied.map((c) => [c, genId(nodes[c].type)]));
        dispatch({ type: "duplicate", id, copies });
        return copies[id] ?? id;
      },
      setGraphFrozen: (id, kind, frozen) => dispatch({ type: "setGraphFrozen", id, kind, frozen }),
      addDrawingObject: (nodeId, object) => dispatch({ type: "addDrawingObject", nodeId, object }),
      updateDrawingObject: (nodeId, objectId, patch) =>
        dispatch({ type: "updateDrawingObject", nodeId, objectId, patch }),
      deleteDrawingObject: (nodeId, objectId) => dispatch({ type: "deleteDrawingObject", nodeId, objectId }),
      arrangeDrawingObjects: (nodeId, op, objectIds) =>
        dispatch({ type: "arrangeDrawingObjects", nodeId, op, objectIds }),
      addDrawingObjects: (nodeId, objects) => dispatch({ type: "addDrawingObjects", nodeId, objects }),
      setDrawingGuides: (nodeId, guides) => dispatch({ type: "setDrawingGuides", nodeId, guides }),
      setDrawingSnap: (nodeId, snap) => dispatch({ type: "setDrawingSnap", nodeId, snap }),
      updateTable: (id, data, label, move) => dispatch({ type: "updateTable", id, data, label, move }),
      updateTableInTab: (tabId, id, data, label) =>
        dispatch({ type: "applyToTab", tabId, action: { type: "updateTable", id, data, label } }),
      createTableWithDataInTab: (tabId, tableType, data, name) => {
        if (!latest.current.tabs[tabId])
          throw new Error("The tab this started in has closed, so nothing was written.");
        const id = genId("table");
        dispatch({ type: "applyToTab", tabId, action: { type: "createTable", id, tableType, data, name } });
        return id;
      },
      removeDataSet: (id, data, setName, label) => dispatch({ type: "removeDataSet", id, data, setName, label }),
      convertTableToNested: (id, spec) => {
        const node = activeNow().nodes[id];
        if (!node || node.type !== "table") throw new Error(`no table with id “${id}” in this project.`);
        if (node.tableType !== "column")
          throw new Error(
            `only a Column table converts to Nested — “${node.name}” is a ${TABLES[node.tableType!].label} table.`,
          );
        if (node.frozen) throw new Error(`table “${node.name}” is frozen — unfreeze it before converting it.`);
        dispatch({
          type: "convertTableToNested",
          id,
          data: convertColumnToNested(node.data!, spec),
          label: "Convert to Nested",
        });
      },
      convertNestedImportToNested: (id) => {
        const node = activeNow().nodes[id];
        if (!node || node.type !== "table") throw new Error(`no table with id “${id}” in this project.`);
        if (node.tableType !== "column")
          throw new Error(
            `only a Column table converts to Nested — “${node.name}” is a ${TABLES[node.tableType!].label} table.`,
          );
        if (node.frozen) throw new Error(`table “${node.name}” is frozen — unfreeze it before converting it.`);
        dispatch({
          type: "convertTableToNested",
          id,
          data: convertNestedImportToNested(node.data!),
          label: "Convert to Nested",
        });
      },
      updateGraph: (id, options) => dispatch({ type: "updateGraph", id, options, at: Date.now() }),
      stylePoints: (tableId, keys, style, by) => dispatch({ type: "stylePoints", tableId, keys, style, by }),
      setNotes: (id, notes) => dispatch({ type: "setNotes", id, notes, at: Date.now() }),
      setTags: (id, tags) => dispatch({ type: "setTags", id, tags }),
      setScripts: (scripts) => dispatch({ type: "setScripts", scripts }),
      saveLayout: (graphId, name) => {
        const id = newLayoutId();
        dispatch({ type: "saveLayout", id, name, graphId });
        return id;
      },
      applyLayout: (layoutId, graphId) => dispatch({ type: "applyLayout", layoutId, graphId }),
      renameLayout: (layoutId, name) => dispatch({ type: "renameLayout", layoutId, name }),
      updateLayout: (layoutId, graphId) => dispatch({ type: "updateLayout", layoutId, graphId }),
      deleteLayout: (layoutId) => dispatch({ type: "deleteLayout", layoutId }),
      createFolder: (name, color, tableId) => {
        const id = newFolderId();
        dispatch({ type: "createFolder", id, name, color, tableId });
        return id;
      },
      renameFolder: (folderId, name) => dispatch({ type: "renameFolder", folderId, name }),
      setFolderColor: (folderId, color) => dispatch({ type: "setFolderColor", folderId, color }),
      setFolderCollapsed: (folderId, collapsed, transient) =>
        dispatch({ type: "setFolderCollapsed", folderId, collapsed, transient }),
      deleteFolder: (folderId) => dispatch({ type: "deleteFolder", folderId }),
      setTableFolder: (tableId, folderId) => dispatch({ type: "setTableFolder", tableId, folderId }),
      updateGraphs: (updates) => dispatch({ type: "updateGraphs", updates, at: Date.now() }),
      unifyGraphs: (sourceId, targetIds, groupId) =>
        dispatch({ type: "unifyGraphs", sourceId, targetIds, groupId, at: Date.now() }),
      updateFloatingNotes: (id, notes) => dispatch({ type: "updateFloatingNotes", id, notes, at: Date.now() }),
      setSheetHighlight: (id, highlight) => dispatch({ type: "setHighlight", id, highlight }),
      setResultCellBackground: (id, key, color) => dispatch({ type: "setResultCellBackground", id, key, color }),
      openSelector: (selector) => dispatch({ type: "openSelector", selector }),
      closeSelector: () => dispatch({ type: "closeSelector" }),
      setOpenError: (error) => dispatch({ type: "setOpenError", error }),
      reorderTables: (order) => dispatch({ type: "reorderRoot", order }),
      reorderChildren: (parentId, order) => dispatch({ type: "reorderChildren", parentId, order }),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      loadProject: (payload) => {
        // A new project replaces the old one, so the previous import's
        // graph-regen offer dies with it — the plans are import-time only,
        // never persisted (seq 291). The import paths set fresh plans
        // after loading.
        clearRegenPlans();
        // Sweep 118: the old project's load warnings die with it here,
        // centrally — the MCP import paths load through this same door
        // and cleared nothing, leaving stale warnings on the new
        // project (the GUI import paths clear redundantly, harmlessly).
        // A load with issues of its own records them after this.
        clearLoadWarnings(latest.current.activeId);
        dispatch({ type: "load", ...payload });
      },
      markProjectSaved: (filePath, savedRevision) => dispatch({ type: "markSaved", filePath, savedRevision }),
      relocateProject: (filePath, tabId) =>
        dispatch({ type: "applyToTab", tabId, action: { type: "relocate", filePath } }),
      // TITER-468: tabs. `get` and the project actions above always land
      // on the active tab; these reach a named tab instead.
      getTabState: (tabId) => latest.current.tabs[tabId],
      getTabEntries: () => tabInfos(latest.current),
      openTab: (duplicate) => {
        const id = newTabId();
        dispatch({ type: "openTab", id, duplicate });
        return id;
      },
      closeTab: (tabId) => {
        // Sweep 118: a closed tab's warnings go with it (the
        // load-warnings doc promised this; no close path did it).
        clearLoadWarnings(tabId);
        dispatch({ type: "closeTab", id: tabId });
      },
      activateTab: (tabId) => dispatch({ type: "activateTab", id: tabId }),
      moveTab: (tabId, toIndex) => dispatch({ type: "moveTab", id: tabId, toIndex }),
      loadProjectIntoTab: (tabId, payload) => {
        // Same regen-offer reasoning as loadProject: loading a project
        // into a tab kills the previous import's offer.
        clearRegenPlans();
        clearLoadWarnings(tabId); // sweep 118: see loadProject
        dispatch({ type: "applyToTab", tabId, action: { type: "load", ...payload } });
      },
      markTabSaved: (tabId, filePath, savedRevision) =>
        dispatch({ type: "applyToTab", tabId, action: { type: "markSaved", filePath, savedRevision } }),
    };
    return self;
  }, []);

  const value = React.useMemo<ProjectContextValue>(() => {
    const activeNode = state.activeNodeId ? (state.nodes[state.activeNodeId] ?? null) : null;
    // The active table: the active node itself when it is one, else its
    // parent when that is a table — a flow graph's parent is its sample,
    // not a table, so it reports none (seq 450).
    const activeTableId = !activeNode
      ? null
      : activeNode.type === "table"
        ? activeNode.id
        : activeNode.parentId && state.nodes[activeNode.parentId]?.type === "table"
          ? activeNode.parentId
          : null;

    return {
      ...actions,
      nodes: state.nodes,
      rootOrder: state.rootOrder,
      childOrder: state.childOrder,
      activeNodeId: state.activeNodeId,
      recentNodeIds: state.recentNodeIds,
      activeNode,
      activeTableId,
      projectName: state.projectName,
      scripts: state.scripts,
      savedLayouts: state.savedLayouts,
      tableFolders: state.tableFolders,
      selector: state.selector,
      filePath: state.filePath,
      isDirty: state.isDirty,
      revision: state.revision,
      undoName: state.past.at(-1)?.label,
      redoName: state.future.at(-1)?.label,
      undoNotice: state.undoNotice ?? null,
      // TITER-468: the window's tabs (the active tab's project is the
      // `state` above). The tab list is recomputed from `tabs` on every
      // dispatch — a tab change is a re-render anyway.
      tabs: tabInfos(tabs),
      activeTabId: tabs.activeId,
    };
  }, [state, actions, tabs]);

  // The outline as text: editing what a table or a graph holds leaves it the same, so
  // the outline stays the same object and the sidebar doesn't redraw.
  const outlineText = JSON.stringify({
    // Sweep 159: the sidebar sees a transiently unfolded folder as
    // open; the persisted folders in state (what save/MCP read) stay
    // folded.
    folders: (state.tableFolders ?? []).map((f) =>
      f.collapsed && state.transientUnfoldedFolderIds?.includes(f.id)
        ? { id: f.id, name: f.name, color: f.color }
        : f,
    ),
    tables: state.rootOrder
      .filter((id) => state.nodes[id]?.type === "table")
      .map((id) => ({ ...outlineNode(state.nodes[id]), children: childrenOf(state, id).map(outlineNode) })),
    // FlowJo (seq 450): the flow samples, each with its flow graphs — a
    // sample with no surface cannot be selected, and a flow graph cannot
    // be created from it.
    samples: state.rootOrder
      .filter((id) => state.nodes[id]?.type === "sample")
      .map((id) => ({ ...outlineNode(state.nodes[id]), children: childrenOf(state, id).map(outlineNode) })),
    infos: state.rootOrder
      .filter((id) => state.nodes[id]?.type === "info")
      .map((id) => outlineNode(state.nodes[id])),
    figures: state.rootOrder
      .filter((id) => state.nodes[id]?.type === "figure")
      .map((id) => outlineNode(state.nodes[id])),
    orphaned: state.rootOrder
      .filter((id) => state.nodes[id]?.type === "analysis" && state.nodes[id]?.orphaned)
      .map((id) => outlineNode(state.nodes[id])),
  });
  const outline = React.useMemo<Outline>(
    () => ({ ...JSON.parse(outlineText), activeNodeId: state.activeNodeId }),
    [outlineText, state.activeNodeId],
  );

  return (
    <ActionsContext.Provider value={actions}>
      <OutlineContext.Provider value={outline}>
        <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
      </OutlineContext.Provider>
    </ActionsContext.Provider>
  );
}

function useProjectContext<T>(context: React.Context<T | null>): T {
  const value = React.useContext(context);
  if (!value) throw new Error("The project's hooks must be used inside <ProjectProvider>");
  return value;
}

/** The whole project: redraws with any change to it. */
export const useProjectStore = () => useProjectContext(ProjectContext);
/** What changes the project, and a look at it: never redraws. */
export const useProjectActions = () => useProjectContext(ActionsContext);
/** The sidebar's outline: redraws when a name, the order, what a graph draws or the selection changes. */
export const useOutline = () => useProjectContext(OutlineContext);
