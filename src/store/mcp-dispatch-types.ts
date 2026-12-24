// Types, dependency adapters, and shared table/arg helpers for the MCP dispatcher.
import { runAnalysis } from "../stats";
import type { AnalysisParams, AnalysisResult, AnalysisType } from "../stats/types";
import { fileName } from "../lib/paths";
import type { WandReport } from "../lib/wand";
import type { BatchReport } from "../lib/batch-analysis";
import {
  type PluginAnalysisOutcome,
  type PluginAnalysisResult,
  type PluginParamValues,
} from "../plugins";
import {
  defaultDocumentIo,
  type DocumentDeps,
  type DocumentIo,
  type DocumentState,
  type MergeDeps,
} from "./mcp-document";
import { type GraphJobDeps } from "./mcp-graphs";
import {
  defaultExportIo,
  type ClipboardIo,
  type CopyGraphImageRenderer,
  type ExportIo,
  type ExportJobDeps,
} from "./mcp-export";
import { type FlowJobDeps } from "./mcp-flow";
import { type TabsJobDeps } from "./mcp-tabs";
import { type FolderJobDeps } from "./mcp-folders";
import { type SheetMetaJobDeps } from "./mcp-sheet-meta";
import { readDataBytes, readDataText, type McpJob } from "../native";
import { jobErr } from "./mcp-job-helpers";
export { jobErr } from "./mcp-job-helpers";
import type { ProjectTabInfo } from "./use-project-store";
import type { ProjectNode, RowGroup, TableData, TableType } from "./types";
import type { TableMove } from "./references";
import type { FlowCompensationRef, FlowGatingRef, FlowSampleRef, FlowTransformRef } from "../flow/sample";
import { seriesKeyOf } from "../lib/columns";
import { refreshLevelOrder, variableTypesOf } from "../lib/variable-types";
import { SUMMARY_FORMATS, summarySubcolumns, type SummaryFormat } from "../lib/summary-format";
import { CELL_BACKGROUND_COLORS, isCellBackgroundColor, type CellBackgroundColor } from "../lib/cell-colors";
import { missingNodeJobMessage } from "../lib/missing-node";
import { growRowGroups, shiftRowGroupsForDelete, type ConvertToNestedSpec } from "../views/tables/table-data";

/** What one job's execution reports: the outcome, and what it created. */
export interface JobCompletion {
  result: unknown;
  created?: Record<string, unknown>;
}

/** What `executeJob` needs from the app, injected so tests can drive it
 *  without a webview. */
export interface JobDeps {
  context?: import("../services/context").OperationContext;
  /** Set by the plugin host only. Never derived from a remote MCP job. */
  releaseReference?: import("../lib/release-source").ReleaseReference;
  /** The plugin host's import operation id for that release. Set by the
   *  plugin host only (like `releaseReference`), never from job args:
   *  a retry carrying the same id returns the one table it created. */
  releaseOperationId?: string;
  /** The project as it is now, for the job to look at. The undo stacks
   *  ride along for the L3 undo/redo branches (DocumentState has none);
   *  the live state (store.get) already carries them. */
  getState: () => DocumentState & { past?: { label: string }[]; future?: { label: string }[] };
  /** Keep a successful live run on its analysis node, as the analysis view does. */
  cacheAnalysisResult: (id: string, result: AnalysisResult | PluginAnalysisResult) => void;
  /** Whether this job id has been cancelled (the hook passes a closure
   *  over `cancelledRef`; a harness driving `run-analysis` without a
   *  dispatcher omits it and nothing is ever cancelled). The
   *  `run-analysis` branch checks it before publishing, and again after
   *  the publish await before caching, so a run whose cancel landed
   *  mid-flight — or mid-publish — discards its outcome instead of
   *  publishing or caching a result for a cancelled job
   *  (state_q16_cancel_job). */
  isJobCancelled?: (jobId: string) => boolean;
  /** Publish an analysis outcome for `titer_read_results` (default: the real one). */
  publishResult?: (analysisId: string, outcome: unknown) => void;
  /** Withdraw a just-published outcome that turned stale/frozen during
   *  the publish await (sweep 129 M3; default: the real one). Only the
   *  exact outcome is withdrawn — a fresher publish stands. */
  withdrawResult?: (analysisId: string, outcome: unknown) => void | Promise<void>;
  /** Run an analysis (default: the real `runAnalysis`). */
  run?: typeof runAnalysis;
  /** Run a plugin analysis on a table (default: the cached `runPluginAnalysisOnTable`). */
  runPluginAnalysis?: (id: string, data: TableData, params?: PluginParamValues) => Promise<PluginAnalysisOutcome>;
  /** Create an analysis node on a table (default: the real store action). */
  createAnalysis?: (parentId: string, analysisType: AnalysisType, analysisParams?: AnalysisParams) => string;
  /** Create a flow sample node from an imported FCS file (seq 443;
   *  default: the real store action). */
  createFlowSample?: (ref: FlowSampleRef) => string;
  /** Update a flow sample node's compensation record (seq 447;
   *  default: the real store action). */
  updateFlowSampleCompensation?: (sampleId: string, compensation: FlowCompensationRef) => void;
  /** Create a flow population-stats table node (seq 449; default: the
   *  real store action). */
  createFlowStatsTable?: (table: TableData, name: string, sampleIds: readonly string[]) => string;
  /** Record a transform on a flow sample node (seq 448; default: the
   *  real store action). */
  updateFlowSampleTransforms?: (sampleId: string, transform: FlowTransformRef) => void;
  /** Record a gating tree on a flow sample node (seq 450; default: the
   *  real store action). */
  updateFlowSampleGating?: (sampleId: string, gating: FlowGatingRef) => void;
  /** Create a plugin analysis node on a table (default: the real store action). */
  createPluginAnalysis?: (parentId: string, pluginId: string, params?: PluginParamValues) => string;
  /** Rename any node (default: the real store action). */
  renameNode?: (id: string, name: string) => void;
  /** Freeze or unfreeze an analysis node (default: the real store action). */
  setAnalysisFrozen?: (id: string, frozen: boolean) => void;
  /** Paint (or clear) one results-table cell (seq 325; default: the real store action). */
  setResultCellBackground?: (id: string, key: string, color: CellBackgroundColor | null) => void;
  /** Freeze or unfreeze a table node (default: the real store action). */
  setTableFrozen?: (id: string, frozen: boolean) => void;
  /** Replace an analysis node's params (default: the real store action). */
  setAnalysisParams?: (id: string, params: AnalysisParams) => void;
  /** Copy an example table's analyses + graphs onto target tables, as one
   *  undo step (default: the real store action). Returns the per-table
   *  report. */
  applyWand?: (exampleId: string, targetIds: string[], prefix: string) => WandReport;
  /** Run one analysis definition on every matching target table, as one
   *  undo step (default: the real store action). Returns the per-table
   *  report (created / skipped with reasons). */
  batchRunAnalysis?: (
    analysisType: AnalysisType,
    params: AnalysisParams,
    targetIds: string[],
    name?: string,
  ) => BatchReport;
  /** Replace the whole project with a script run's result, as one undo
   *  step (default: the real store action). */
  applyScript?: (doc: {
    nodes: Record<string, ProjectNode>;
    rootOrder: string[];
    childOrder: Record<string, string[]>;
    activeNodeId: string | null;
    projectName?: string;
  }) => void;
  /** Load a project into the store (the import job replaces it). */
  loadProject?: DocumentDeps["loadProject"];
  /** Append another project's sheets to this one, as one undo step (the
   *  merge job — File ▸ Merge, seq 180). */
  mergeProject?: MergeDeps["mergeProject"];
  /** Mark the project saved (the save job). */
  markSaved?: DocumentDeps["markSaved"];
  /** Headless document IO; defaults to the real native calls. */
  io?: DocumentIo;
  /** Headless export IO; defaults to the real `write_file` call. A
   *  harness driving the table-data jobs in node injects a stub here. */
  exportIo?: ExportIo;
  /** Write to the system clipboard for the copy jobs (seq 296 PNG,
   *  seq 430 table; default: the real native pasteboard writes). A
   *  harness driving a copy job in node injects a stub here. */
  clipboard?: ClipboardIo;
  /** Render a graph/figure to PNG bytes for the copy job (seq 296;
   *  default: the real offscreen renderers). A harness injects a stub. */
  copyRender?: CopyGraphImageRenderer;
  /** Read a linked-paste source file (default: the real native reads — text
   *  for delimited files, bytes for `.xlsx`). A harness driving the linked
   *  jobs in node injects a stub here. */
  readLinkedSource?: (sourcePath: string, kind: "csv" | "xlsx") => Promise<string | Uint8Array>;
  /** The project actions the table branches dispatch through (L3). The
   *  hook passes the real ones; a harness that drives only `noop` /
   *  `run-analysis` may omit them, and a table job then errors plainly.
   *  The graph / figure / info-sheet branches (L6) ride the same object:
   *  `renameNode` is shared, the rest are L6's. */
  actions?: {
    createTable: (tableType: TableType) => void;
    createTableWithData: (tableType: TableType, data: TableData, name: string, releaseSource?: ProjectNode["releaseSource"]) => string | void;
    /** A table of simulated values ("Simulated data", numbered). */
    createSimulatedTable: (tableType: TableType, data: TableData) => void;
    updateTable: (id: string, data: TableData, label: string, move?: TableMove) => void;
    /** Remove one data set from a table (seq 309): the analyses that ran
     *  on it orphan in the same undo step. */
    removeDataSet: (id: string, data: TableData, setName: string, label: string) => void;
    /** Rebuild a Column table as Nested (seq 450): each dataset becomes a
     *  group, its rows splitting into `spec`'s subgroups in order. */
    convertTableToNested: (id: string, spec: ConvertToNestedSpec) => void;
    /** Rebuild an imported Prism nested table as Nested (seq 305): the
     *  Column table's "Group_1" subcolumns regroup into their groups. */
    convertNestedImportToNested: (id: string) => void;
    duplicateFamily: (id: string) => void;
    /** Duplicate one sheet, nothing else (seq 236). */
    duplicateNode: (id: string) => void;
    renameNode: (id: string, name: string) => void;
    removeNode: (id: string) => void;
    reorderTables: (order: string[]) => void;
    reorderChildren: (parentId: string, order: string[]) => void;
    undo: () => void;
    redo: () => void;
    createGraph: NonNullable<GraphJobDeps["createGraph"]>;
    updateGraph: NonNullable<GraphJobDeps["updateGraph"]>;
    setGraphSources: NonNullable<GraphJobDeps["setGraphSources"]>;
    /** Move an orphaned analysis under a table that offers its test (seq 242). */
    repointAnalysis: (id: string, tableId: string) => void;
    /** Change a graph's type, keeping its title and size (seq 244). */
    changeGraphType: NonNullable<GraphJobDeps["changeGraphType"]>;
    cloneGraph: NonNullable<GraphJobDeps["cloneGraph"]>;
    /** Unify graphs to one graph's style, as one undo step (seq 458;
     *  `titer_unify_graphs`, seq 633). */
    unifyGraphs: NonNullable<GraphJobDeps["unifyGraphs"]>;
    createFigure: NonNullable<GraphJobDeps["createFigure"]>;
    updateFigure: NonNullable<GraphJobDeps["updateFigure"]>;
    createInfoSheet: NonNullable<GraphJobDeps["createInfoSheet"]>;
    updateInfoSheet: NonNullable<GraphJobDeps["updateInfoSheet"]>;
    /** Append another project's sheets, as one undo step (the merge job). */
    mergeProject: MergeDeps["mergeProject"];
    /** Freeze (or unfreeze) a graph or a figure (seq 237). */
    setGraphFrozen: NonNullable<GraphJobDeps["setGraphFrozen"]>;
    /** Drawing objects on a graph or figure sheet (seq 238). */
    addDrawingObject: NonNullable<GraphJobDeps["addDrawingObject"]>;
    updateDrawingObject: NonNullable<GraphJobDeps["updateDrawingObject"]>;
    deleteDrawingObject: NonNullable<GraphJobDeps["deleteDrawingObject"]>;
    arrangeDrawingObjects: NonNullable<GraphJobDeps["arrangeDrawingObjects"]>;
    /** Floating sticky notes on any sheet node. */
    updateFloatingNotes?: NonNullable<GraphJobDeps["updateFloatingNotes"]>;
    /** Saved layouts (seq 459, surfaced seq 634). */
    saveLayout: NonNullable<GraphJobDeps["saveLayout"]>;
    applyLayout: NonNullable<GraphJobDeps["applyLayout"]>;
    renameLayout: NonNullable<GraphJobDeps["renameLayout"]>;
    updateLayout: NonNullable<GraphJobDeps["updateLayout"]>;
    deleteLayout: NonNullable<GraphJobDeps["deleteLayout"]>;
    /** Duplicate gallery graphs as one undo step (seq 964 remainder).
     *  Optional: a harness driving other jobs need not wire it. */
    duplicateGalleryGraphs?: (ids: string[]) => import("../lib/gallery").GalleryBatchDuplicateResult;
    /** Replace the project's saved scripts (seq 228, surfaced seq 964
     *  remainder). Optional so older harnesses still typecheck. */
    setScripts?: (scripts: import("./types").ProjectScript[]) => void;
    /** Table folders (seq 954, surfaced seq 964). Optional so older
     *  harnesses that build `actions` by hand still typecheck. */
    createFolder?: NonNullable<FolderJobDeps["createFolder"]>;
    renameFolder?: NonNullable<FolderJobDeps["renameFolder"]>;
    setFolderColor?: NonNullable<FolderJobDeps["setFolderColor"]>;
    setFolderCollapsed?: NonNullable<FolderJobDeps["setFolderCollapsed"]>;
    deleteFolder?: NonNullable<FolderJobDeps["deleteFolder"]>;
    setTableFolder?: NonNullable<FolderJobDeps["setTableFolder"]>;
    /** Sheet metadata + activation (seq 964 audit remainder).
     *  Optional so older harnesses still typecheck. */
    setNotes?: NonNullable<SheetMetaJobDeps["setNotes"]>;
    setTags?: NonNullable<SheetMetaJobDeps["setTags"]>;
    setSheetHighlight?: NonNullable<SheetMetaJobDeps["setSheetHighlight"]>;
    setActiveNode?: NonNullable<SheetMetaJobDeps["setActiveNode"]>;
    /** Tabs (TITER-468, surfaced seq 468). */
    getTabEntries: () => ProjectTabInfo[];
    openTab: (duplicate?: boolean) => string;
    closeTab: (tabId: string) => void;
    activateTab: (tabId: string) => void;
    moveTab?: (tabId: string, toIndex: number) => void;
  };
  /** Wait for the store to settle after a dispatch, so a `getState()` read
   *  sees the dispatched change. In the app this is two macrotasks (React
   *  flushes the render + layout effects before them); a harness driving
   *  the reducer synchronously leaves it out (a no-op). */
  flush?: () => Promise<void>;
  /** Wait for the store's monotonic `revision` to move past a pre-dispatch
   *  value (the v1.6 race fix): the read-back branches (create-table,
   *  duplicate-family, simulate-data, apply-wand, undo, redo) use this
   *  instead of `flush`, so a `getState()` read after a dispatch sees the
   *  dispatched change even when React defers the commit past two
   *  zero-timers. A harness driving the reducer synchronously omits it
   *  (the state is already current). */
  flushUntilRevision?: (before: number) => Promise<void>;
}

/** The document jobs' deps, from the job deps. */
export function toDocumentDeps(deps: JobDeps): DocumentDeps {
  return {
    getState: deps.getState,
    hasDirtyBackgroundTabs: () => deps.actions?.getTabEntries().some((tab) => !tab.active && tab.isDirty) ?? false,
    loadProject:
      deps.loadProject ??
      (() => {
        throw new Error("This window can't load a project (no loadProject).");
      }),
    markSaved:
      deps.markSaved ??
      (() => {
        throw new Error("This window can't mark a project saved (no markSaved).");
      }),
    io: deps.io ?? defaultDocumentIo,
  };
}

/** The graph jobs' deps, from the job deps — the graph actions ride
 *  L3's shared `actions` object (a harness that omits it gets the
 *  plain "no store action" error from the graph module's `need`). */
export function toGraphDeps(deps: JobDeps): GraphJobDeps {
  const a = deps.actions;
  return {
    getState: deps.getState,
    createGraph: a?.createGraph,
    updateGraph: a?.updateGraph,
    setGraphSources: a?.setGraphSources,
    changeGraphType: a?.changeGraphType,
    cloneGraph: a?.cloneGraph,
    unifyGraphs: a?.unifyGraphs,
    createFigure: a?.createFigure,
    updateFigure: a?.updateFigure,
    createInfoSheet: a?.createInfoSheet,
    updateInfoSheet: a?.updateInfoSheet,
    renameNode: a?.renameNode,
    setGraphFrozen: a?.setGraphFrozen,
    addDrawingObject: a?.addDrawingObject,
    updateDrawingObject: a?.updateDrawingObject,
    deleteDrawingObject: a?.deleteDrawingObject,
    arrangeDrawingObjects: a?.arrangeDrawingObjects,
    updateFloatingNotes: a?.updateFloatingNotes,
    saveLayout: a?.saveLayout,
    applyLayout: a?.applyLayout,
    renameLayout: a?.renameLayout,
    updateLayout: a?.updateLayout,
    deleteLayout: a?.deleteLayout,
  };
}

/** The merge job's deps, from the job deps — the merge action rides
 *  L3's shared `actions` object (a harness that omits it gets the plain
 *  "no store action" error from `needMergeProject` below). */
export function toMergeDeps(deps: JobDeps): MergeDeps {
  return {
    getState: deps.getState,
    mergeProject:
      deps.mergeProject ??
      deps.actions?.mergeProject ??
      (() => {
        throw new Error("This window can't merge projects (no mergeProject).");
      }),
    io: deps.io ?? defaultDocumentIo,
  };
}

/** The flow jobs' deps, from the job deps (seq 443) — the import job
 *  needs the store's sample action plus the settle wait; the transform
 *  job (seq 448) needs the record action too. */
export function toFlowDeps(deps: JobDeps): FlowJobDeps {
  return {
    getState: deps.getState,
    createFlowSample: deps.createFlowSample,
    updateFlowSampleCompensation: deps.updateFlowSampleCompensation,
    createFlowStatsTable: deps.createFlowStatsTable,
    updateFlowSampleTransforms: deps.updateFlowSampleTransforms,
    updateFlowSampleGating: deps.updateFlowSampleGating,
    exportIo: deps.exportIo,
    flushUntilRevision: deps.flushUntilRevision,
    flush: deps.flush,
  };
}

/** The tab jobs' deps, from the job deps — the tab actions ride L3's
 *  shared `actions` object (a harness that omits it gets the plain "no
 *  store action" error from the tab module's `need`); the close-save
 *  path saves through the document deps (the save reads the ACTIVE tab,
 *  so the tab is activated + settled first). */
export function toFolderDeps(deps: JobDeps): FolderJobDeps {
  const a = deps.actions;
  return {
    getState: deps.getState,
    createFolder: a?.createFolder,
    renameFolder: a?.renameFolder,
    setFolderColor: a?.setFolderColor,
    setFolderCollapsed: a?.setFolderCollapsed,
    deleteFolder: a?.deleteFolder,
    setTableFolder: a?.setTableFolder,
  };
}

export function toSheetMetaDeps(deps: JobDeps): SheetMetaJobDeps {
  const a = deps.actions;
  return {
    getState: deps.getState,
    setNotes: a?.setNotes,
    setTags: a?.setTags,
    setSheetHighlight: a?.setSheetHighlight,
    setActiveNode: a?.setActiveNode,
  };
}

export function toTabsDeps(deps: JobDeps): TabsJobDeps {
  const a = deps.actions;
  return {
    getTabEntries: a?.getTabEntries,
    openTab: a?.openTab,
    closeTab: a?.closeTab,
    activateTab: a?.activateTab,
    moveTab: a?.moveTab,
    flush: deps.flush,
    document: toDocumentDeps(deps),
  };
}

/** The export jobs' deps, from the job deps — exports read state and
 *  write a file, so they need no store actions, only the file IO. */
export function toExportDeps(deps: JobDeps): ExportJobDeps {
  return {
    getState: deps.getState,
    io: deps.exportIo ?? defaultExportIo,
    // The overlay runs: the dispatcher's `run` (the real `runAnalysis`
    // in the app, a stub in a harness), so headless exports draw the
    // graph's overlays from the same cache the views read.
    run: deps.run ?? runAnalysis,
    clipboard: deps.clipboard,
    copyRender: deps.copyRender,
  };
}

/** A job arg that must be a string when present (null reads as omitted —
 *  Rust sends `null` for an absent `Option`, and the dispatcher must not
 *  mistake that for a value). */
export function optString(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error(`Job argument “${name}” must be a string.`);
  return value;
}

/** A job arg that must be a non-empty string. */
export function reqString(value: unknown, name: string): string {
  const found = optString(value, name);
  if (found === undefined || found === "") throw new Error(`Job argument “${name}” is required.`);
  return found;
}

// ── Data-table actions (L3) ────────────────────────────────────────────
// The nine table tools run through the same dispatch as `run-analysis`,
// but they execute store calls, not R. The Rust side validates the args
// loosely from the snapshot before enqueueing; the branches below are the
// authority — they validate against live state and throw plain-language
// errors the awaiting tool returns as tool errors.

/** The eight table types, as the tools spell them. */
const TABLE_TYPES: TableType[] = ["column", "xy", "grouped", "nested", "multiple", "contingency", "survival", "parts-of-whole"];

/** The table branches' store actions — a job without them cannot run. */
export function tableActions(job: McpJob, deps: JobDeps): NonNullable<JobDeps["actions"]> {
  if (!deps.actions) throw jobErr(job, "needs the project actions — this dispatcher was built without them.");
  return deps.actions;
}

/** One arg, as a string — missing or the wrong type is a plain error. */
export function argString(job: McpJob, args: unknown, key: string): string {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (typeof value !== "string" || !value) throw jobErr(job, `needs a ${key} string.`);
  return value;
}

/** One optional arg, as a string — present but the wrong type is an error. */
export function argOptString(job: McpJob, args: unknown, key: string): string | undefined {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw jobErr(job, `needs ${key} to be a string.`);
  return value;
}

/** One arg, as a non-negative integer — missing, fractional or negative is an error. */
export function argInt(job: McpJob, args: unknown, key: string, fallback?: number): number {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) {
    if (fallback !== undefined) return fallback;
    throw jobErr(job, `needs a ${key} integer.`);
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw jobErr(job, `needs ${key} to be a non-negative integer, not ${JSON.stringify(value)}.`);
  }
  return value;
}

/** One arg, as a boolean — missing or the wrong type is an error. */
export function argBool(job: McpJob, args: unknown, key: string): boolean {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (typeof value !== "boolean") throw jobErr(job, `needs ${key} to be true or false.`);
  return value;
}

/** One optional arg, as a boolean — missing takes `fallback`. */
export function argOptBool(job: McpJob, args: unknown, key: string, fallback: boolean): boolean {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") throw jobErr(job, `needs ${key} to be true or false.`);
  return value;
}

/** One optional arg, as a finite number — present but not a number is an error. */
export function argOptNumber(job: McpJob, args: unknown, key: string): number | undefined {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw jobErr(job, `needs ${key} to be a number, not ${JSON.stringify(value)}.`);
  }
  return value;
}

/** One arg, as an array of strings — missing or mistyped is an error. */
export function argStringArray(job: McpJob, args: unknown, key: string): string[] {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    throw jobErr(job, `needs ${key} to be an array of strings.`);
  }
  return value as string[];
}

/** One optional arg, as an array of strings — present but mistyped is an error. */
export function argOptStringArray(job: McpJob, args: unknown, key: string): string[] | undefined {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    throw jobErr(job, `needs ${key} to be an array of strings.`);
  }
  return value as string[];
}

/** The table type of a create-table job — one of the seven, spelled in full. */
export function argTableType(job: McpJob, args: unknown): TableType {
  const value = argString(job, args, "table_type");
  if (!(TABLE_TYPES as string[]).includes(value)) {
    throw jobErr(job, `has no table type “${value}” — the types are ${TABLE_TYPES.join(", ")}.`);
  }
  return value as TableType;
}

/** The optional table type of an import-data-file job — omitted, the
 *  importer reads the type from the file (seq 606). */
export function argOptTableType(job: McpJob, args: unknown): TableType | undefined {
  const value = argOptString(job, args, "table_type");
  if (value === undefined) return undefined;
  if (!(TABLE_TYPES as string[]).includes(value)) {
    throw jobErr(job, `has no table type “${value}” — the types are ${TABLE_TYPES.join(", ")}.`);
  }
  return value as TableType;
}

/** A table node, by id — a missing node, or a node of another kind, is a plain error. */
export function tableNode(job: McpJob, state: ReturnType<JobDeps["getState"]>, tableId: string): ProjectNode {
  const node = state.nodes[tableId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("table", tableId)} Ask titer_list_tables for the ids.`);
  if (node.type !== "table") {
    throw jobErr(job, `“${tableId}” is not a table (it is a ${node.type}).`);
  }
  return node;
}

/** A linked-paste source file's contents (Prism 11, seq 168): the injected
 *  reader, or the real native reads — text for delimited files, bytes for
 *  `.xlsx`. A source that can't be read is a plain error naming the file. */
export async function readLinkedSource(
  job: McpJob,
  deps: JobDeps,
  sourcePath: string,
  kind: "csv" | "xlsx",
): Promise<string | Uint8Array> {
  const read =
    deps.readLinkedSource ??
    ((path: string, k: "csv" | "xlsx") => (k === "xlsx" ? readDataBytes(path) : readDataText(path)));
  try {
    return await read(sourcePath, kind);
  } catch {
    throw jobErr(job, `“${fileName(sourcePath)}” couldn't be read — the file may have moved or been deleted.`);
  }
}

/** A node of any kind, by id. */
export function anyNode(job: McpJob, state: ReturnType<JobDeps["getState"]>, nodeId: string): ProjectNode {
  const node = state.nodes[nodeId];
  if (!node) throw jobErr(job, `${missingNodeJobMessage("node", nodeId)} Ask titer_list_projects for the ids.`);
  return node;
}

export const plural = (n: number, word: string) => (n > 1 ? `${n} ${word}s` : word);

/** `count` empty rows, `width` columns wide. */
export const emptyRows = (count: number, width: number): (string | null)[][] =>
  Array.from({ length: count }, () => Array<string | null>(width).fill(null));

/** One cell of a tool-supplied table: null, a string, or a finite number
 *  (written as its decimal text — the grid stores strings). An empty string
 *  reads as blank, as the grid writes it. Anything else is a plain error. */
export function toolCell(job: McpJob, cell: unknown, where: string): string | null {
  if (cell === null || cell === undefined) return null;
  if (typeof cell === "string") return cell === "" ? null : cell;
  if (typeof cell === "number" && Number.isFinite(cell)) return String(cell);
  throw jobErr(job, `has a cell at ${where} that is not a string, a number or null (${JSON.stringify(cell)}).`);
}

/**
 * The shape of a grouped table's columns: its groups, in order, each with
 *  its sub-column suffixes — or the plain-language reason the columns do
 *  not form one. A grouped table's columns are always "Group:Sub" shaped
 *  with every group holding the same sub-columns; anything else would
 *  break the grid's group headers, so it is an error, not a silent rebuild.
 */
export function groupedShape(
  columns: string[],
  lead: number,
): { groups: string[]; replicates: number; suffixes: string[] } | { error: string } {
  const dataCols = columns.slice(lead);
  if (dataCols.length === 0) return { error: "needs at least one data column after the row-title column." };
  if (dataCols.some((n) => !n.includes(":"))) {
    return { error: "a grouped table's columns must be “Group:Sub-column” shaped (e.g. “A:Y1”), not plain names." };
  }
  const groups: string[] = [];
  const suffixesOf = new Map<string, string[]>();
  for (const name of dataCols) {
    const key = seriesKeyOf(name);
    const suffix = name.slice(name.indexOf(":") + 1);
    if (!suffix) return { error: `column “${name}” has an empty sub-column name.` };
    if (!suffixesOf.has(key)) {
      groups.push(key);
      suffixesOf.set(key, []);
    }
    suffixesOf.get(key)!.push(suffix);
  }
  const first = suffixesOf.get(groups[0])!;
  for (const group of groups.slice(1)) {
    const suffixes = suffixesOf.get(group)!;
    if (suffixes.length !== first.length || suffixes.some((s, i) => s !== first[i])) {
      return { error: `every group must hold the same sub-columns — group “${group}” holds ${suffixes.join(", ")}, but group “${groups[0]}” holds ${first.join(", ")}.` };
    }
  }
  return { groups, replicates: first.length, suffixes: first };
}

/**
 * The shape of a nested table's columns — "Group:Subgroup:R1" throughout,
 * every group holding the same subgroups and every subgroup the same
 * replicates — or the plain-language reason they do not form one.
 * `suffixes` are the first subgroup's sub-column names ("R1", "R2"… or
 * "Mean", "SD", "N" for a summary table), so a summary format can be
 * detected from them the way grouped tables detect theirs.
 */
export function nestedShape(
  columns: string[],
): { groups: string[]; subgroups: number; replicates: number; suffixes: string[] } | { error: string } {
  const dataCols = columns.slice(1);
  if (dataCols.length === 0) return { error: "needs at least one data column after the row-title column." };
  const parts = dataCols.map((n) => n.split(":"));
  if (parts.some((p) => p.length !== 3 || p.some((s) => !s))) {
    return { error: "a nested table's columns must be “Group:Subgroup:R1” shaped (e.g. “A:S1:R1”)." };
  }
  const groups: string[] = [];
  const subsOf = new Map<string, string[]>();
  const repsOf = new Map<string, number>();
  for (const [g, s] of parts) {
    if (!subsOf.has(g)) {
      groups.push(g);
      subsOf.set(g, []);
    }
    if (!subsOf.get(g)!.includes(s)) subsOf.get(g)!.push(s);
    repsOf.set(`${g}:${s}`, (repsOf.get(`${g}:${s}`) ?? 0) + 1);
  }
  const subCounts = groups.map((g) => subsOf.get(g)!.length);
  if (subCounts.some((n) => n !== subCounts[0])) {
    return { error: "every group must hold the same subgroups." };
  }
  const repCounts = [...repsOf.values()];
  if (repCounts.some((n) => n !== repCounts[0])) {
    return { error: "every subgroup must hold the same number of replicates." };
  }
  return {
    groups,
    subgroups: subCounts[0],
    replicates: repCounts[0],
    suffixes: parts.filter(([g, s]) => g === groups[0] && s === subsOf.get(groups[0])![0]).map((p) => p[2]),
  };
}

/**
 * A grouped table's sub-column format, from its suffixes: a known summary
 *  format when every group's suffixes are that format's sub-columns
 *  ("Mean", "SD", "N"), replicates otherwise. Mirrors the load-time rule
 *  (project-file.ts): a summary format survives only when it fits its columns.
 */
export function detectSummaryFormat(suffixes: string[]): SummaryFormat | undefined {
  for (const format of SUMMARY_FORMATS) {
    if (format.value === "replicates") continue;
    if (summarySubcolumns(format.value).join("\n") === suffixes.join("\n")) return format.value;
  }
  return undefined;
}

/**
 * A whole table from tool-supplied columns + rows, validated against the
 *  table type — the shape check `titer_write_table` (and
 *  `titer_create_table` with data) promises instead of writing a broken
 *  table. `base` is the table being replaced (write): its excluded-cell
 *  marks, row-group bands, column widths, error format, freeze flag and
 *  notes carry over; `excluded` replaces the marks when the call says so,
 *  `rowGroupsIn` replaces the bands when the call says so (an empty list
 *  clears them). A fresh table (create, no base) carries over nothing,
 *  but explicit `excluded` / `cellBackgroundsIn` still apply — dropping
 *  them on create silently changed fits (seq 757).
 */
export function buildTableData(
  job: McpJob,
  type: TableType,
  columnsIn: unknown,
  rowsIn: unknown,
  base?: TableData,
  excludedIn?: unknown,
  rowGroupsIn?: unknown,
  cellBackgroundsIn?: unknown,
): TableData {
  if (!Array.isArray(columnsIn) || columnsIn.length === 0) {
    throw jobErr(job, "needs columns to be a non-empty array of strings (column 0 is the row-title column).");
  }
  const columns: string[] = columnsIn.map((c, i) => {
    // Column 0 is the row-title column and may be empty (Prism leaves it
    // unnamed; the app's own fixtures and file loader carry "" there) —
    // every other column must be named (v1.6 F2, mirroring Rust's
    // `validate_table_shape`).
    if (typeof c !== "string" || (i > 0 && !c)) {
      throw jobErr(job, `has a column at index ${i} that is not a non-empty string — only column 0 (the row-title column) may be empty (${JSON.stringify(c)}).`);
    }
    return c;
  });
  if (new Set(columns).size !== columns.length) {
    const dup = columns.find((c, i) => columns.indexOf(c) !== i);
    throw jobErr(job, `has two columns named “${dup}” — column names must be unique.`);
  }
  if (!Array.isArray(rowsIn)) throw jobErr(job, "needs rows to be an array of arrays.");
  const rows: (string | null)[][] = rowsIn.map((row, r) => {
    if (!Array.isArray(row)) throw jobErr(job, `has a row at index ${r} that is not an array.`);
    if (row.length > columns.length) {
      throw jobErr(job, `has a row at index ${r} with ${row.length} cells but only ${columns.length} columns.`);
    }
    const cells = row.map((cell, c) => toolCell(job, cell, `row ${r}, column ${c}`));
    return [...cells, ...Array<string | null>(columns.length - cells.length).fill(null)];
  });

  // The structural fields, re-derived from the new columns (never trusted
  // from the call — a grouped table's groups are its column names).
  let groups: number | undefined;
  let replicates: number | undefined;
  let subgroups: number | undefined;
  let summaryFormat: SummaryFormat | undefined;
  if (type === "grouped") {
    const shape = groupedShape(columns, 1);
    if ("error" in shape) throw jobErr(job, shape.error);
    groups = shape.groups.length;
    replicates = shape.replicates;
    summaryFormat = detectSummaryFormat(shape.suffixes);
  } else if (type === "nested") {
    const shape = nestedShape(columns);
    if ("error" in shape) throw jobErr(job, shape.error);
    groups = shape.groups.length;
    subgroups = shape.subgroups;
    replicates = shape.replicates;
    summaryFormat = detectSummaryFormat(shape.suffixes);
  } else if (type === "xy") {
    // An XY table's X stays first; the data sets after it may be grouped
    // ("A:Y1"…) or plain ("Y1", "Y2") — the columns decide, either way.
    const lead = columns[1]?.includes(":") ? 1 : 2;
    if (columns.length > lead) {
      const shape = groupedShape(columns, lead);
      if (!("error" in shape)) {
        groups = shape.groups.length;
        replicates = shape.replicates;
        summaryFormat = detectSummaryFormat(shape.suffixes);
      }
    }
  }

  const data: TableData = { columns, rows };
  if (groups !== undefined) data.groups = groups;
  if (replicates !== undefined) data.replicates = replicates;
  if (subgroups !== undefined) data.subgroups = subgroups;
  if (summaryFormat !== undefined) data.summaryFormat = summaryFormat;

  // Row bands (factor-C levels), when the call passes them: grouped tables
  // only, names non-empty + distinct, counts whole and ≥ 1, and the bands
  // must tile the new rows exactly. An explicit list replaces the base
  // bands (an empty list clears them); omitted, the base bands carry over
  // (see below). Rust serializes an absent Option as JSON null, so null
  // means omitted too (the same convention as `excluded`).
  let rowGroupsGiven = false;
  if (rowGroupsIn !== undefined && rowGroupsIn !== null) {
    rowGroupsGiven = true;
    if (!Array.isArray(rowGroupsIn)) {
      throw jobErr(job, "needs row_groups to be an array of {“name”, “count”} pairs.");
    }
    if (type !== "grouped") {
      throw jobErr(job, `has row_groups but is a ${type} table — row bands only apply to grouped tables.`);
    }
    const bands: RowGroup[] = rowGroupsIn.map((band, i) => {
      if (typeof band !== "object" || band === null || Array.isArray(band)) {
        throw jobErr(job, `has a row group at index ${i} that is not a {“name”, “count”} pair (${JSON.stringify(band)}).`);
      }
      const { name, count } = band as Record<string, unknown>;
      if (typeof name !== "string" || !name) {
        throw jobErr(job, `has a row group at index ${i} with no name — every band needs a non-empty name.`);
      }
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
        throw jobErr(job, `has a row group “${name}” with count ${JSON.stringify(count)} — every band needs a whole number of rows, at least 1.`);
      }
      return { name, count };
    });
    const names = bands.map((b) => b.name);
    if (new Set(names).size !== names.length) {
      const dup = names.find((n, i) => names.indexOf(n) !== i);
      throw jobErr(job, `has two row groups named “${dup}” — band names must be distinct.`);
    }
    const total = bands.reduce((sum, b) => sum + b.count, 0);
    if (bands.length && total !== rows.length) {
      throw jobErr(job, `has row_groups covering ${total} rows but the table has ${rows.length} rows — the bands must tile the rows exactly.`);
    }
    if (bands.length) data.rowGroups = bands;
  }
  // A Multiple Variables table's columns are typed on the way in: the
  // values decide (auto) — a replace re-detects the auto ones from the new
  // values while its manual entries (kept below) stick.
  if (type === "multiple") data.variableTypes = variableTypesOf(data);

  // Explicit excluded marks / cell colors apply with or without a base
  // (create passes them too, seq 757); a replace additionally keeps what
  // the call did not replace: the marks, the bands,
  // the widths, the error format, the freeze flag and the notes. It does
  // NOT keep a linked paste (seq 168): the values no longer come from the
  // source, so a later refresh must not overwrite the replacement — the
  // fresh data above carries no link, and none is restored here.
  const onCell = (k: unknown): k is string => {
    const [r, c] =
      typeof k === "string" && /^\d+,\d+$/.test(k) ? k.split(",").map(Number) : [Infinity, Infinity];
    return r < rows.length && c < columns.length && c >= 1;
  };
  // Rust serializes an absent Option as JSON null, so an omitted `excluded`
  // arrives as null, not undefined — null means omitted too (the same
  // convention as `optString`), and the base marks are preserved (v1.6 F5).
  if (excludedIn !== undefined && excludedIn !== null) {
    if (!Array.isArray(excludedIn) || excludedIn.some((k) => typeof k !== "string")) {
      throw jobErr(job, "needs excluded to be an array of “row,col” strings.");
    }
    for (const key of excludedIn as string[]) {
      const [r, c] = /^\d+,\d+$/.test(key) ? key.split(",").map(Number) : [Infinity, Infinity];
      if (r >= rows.length || c >= columns.length || c < 1) {
        throw jobErr(job, `has an excluded cell “${key}” outside the new table (${rows.length} rows, ${columns.length} columns; column 0 is never excluded).`);
      }
      if (rows[r][c] === null) {
        throw jobErr(job, `has an excluded cell “${key}” holding no value — only cells with a value can be excluded.`);
      }
    }
    // Keys store normalized ("0,1", never "00,01"): consumers look marks
    // up by the canonical `${r},${c}` (Low #82).
    if ((excludedIn as string[]).length)
      data.excluded = (excludedIn as string[]).map((key) => {
        const [r, c] = key.split(",").map(Number);
        return `${r},${c}`;
      });
  } else if (base?.excluded) {
    const kept = base.excluded.filter(onCell);
    if (kept.length)
      data.excluded = kept.map((key) => {
        const [r, c] = key.split(",").map(Number);
        return `${r},${c}`;
      });
  }
  // Cell background colors (seq 325), the same convention as `excluded`:
  // when the call passes a map it replaces the table's colors (an empty map
  // clears them); when omitted the base colors carry over, clipped to the
  // new table — a color on a dropped row or column goes with it. Unlike an
  // exclusion, a color may sit on column 0 (a flagged row title) and on an
  // empty cell (a cell flagged to be filled in), so the bounds check here
  // has no value or column-0 restriction.
  const onColorCell = (k: unknown): k is string => {
    const [r, c] =
      typeof k === "string" && /^\d+,\d+$/.test(k) ? k.split(",").map(Number) : [Infinity, Infinity];
    return r < rows.length && c < columns.length;
  };
  if (cellBackgroundsIn !== undefined && cellBackgroundsIn !== null) {
    if (typeof cellBackgroundsIn !== "object" || Array.isArray(cellBackgroundsIn)) {
      throw jobErr(job, "needs cell_backgrounds to be an object mapping “row,col” to a color name.");
    }
    const colors: Record<string, CellBackgroundColor> = {};
    for (const [key, value] of Object.entries(cellBackgroundsIn as Record<string, unknown>)) {
      if (!onColorCell(key)) {
        throw jobErr(
          job,
          `has a cell background “${key}” outside the new table (${rows.length} rows, ${columns.length} columns).`,
        );
      }
      if (!isCellBackgroundColor(value)) {
        throw jobErr(
          job,
          `has a cell background “${key}” naming “${String(value)}” — the colors are ${CELL_BACKGROUND_COLORS.join(", ")}.`,
        );
      }
      const [r, c] = key.split(",").map(Number);
      colors[`${r},${c}`] = value;
    }
    if (Object.keys(colors).length) data.cellBackgrounds = colors;
  } else if (base?.cellBackgrounds) {
    const kept = Object.fromEntries(
      Object.entries(base.cellBackgrounds)
        .filter(([k]) => onColorCell(k))
        .map(([k, v]) => {
          const [r, c] = k.split(",").map(Number);
          return [`${r},${c}`, v] as const;
        }),
    );
    if (Object.keys(kept).length) data.cellBackgrounds = kept;
  }
  // Everything below is replace-only carry-over from the base table.
  if (!base) return data;
  if (!rowGroupsGiven && base.rowGroups) {
    const oldCount = base.rows.length;
    if (rows.length === oldCount) {
      data.rowGroups = base.rowGroups;
    } else if (rows.length === 0) {
      // No rows left: the bands have nothing to tile.
    } else if (rows.length < oldCount) {
      data.rowGroups = shiftRowGroupsForDelete(base.rowGroups, rows.length, oldCount - rows.length);
    } else {
      data.rowGroups = growRowGroups(base.rowGroups, rows.length - oldCount);
    }
  }
  if (base.widths) {
    const widths = Object.fromEntries(Object.entries(base.widths).filter(([name]) => columns.includes(name)));
    if (Object.keys(widths).length) data.widths = widths;
  }
  // A replace keeps the decimal-places settings too (seq 333): they are
  // display-only, so a table rewrite must not silently drop them. There is
  // no edit-table op to set them yet — that is a follow-up for the PM.
  if (base.decimals) {
    const decimals = Object.fromEntries(Object.entries(base.decimals).filter(([name]) => columns.includes(name)));
    if (Object.keys(decimals).length) data.decimals = decimals;
  }
  // Integer-only declarations (seq 337) carry over the same way: keyed by
  // column name, clipped to surviving columns — a replace must not silently
  // drop the entry guard (the write path below refuses non-integers).
  if (base.integerColumns) {
    const integerColumns = Object.fromEntries(
      Object.entries(base.integerColumns).filter(([name]) => columns.includes(name)),
    );
    if (Object.keys(integerColumns).length) data.integerColumns = integerColumns;
  }
  if (base.hideRowTitles) data.hideRowTitles = true;
  if (base.errorFormat) data.errorFormat = base.errorFormat;
  if (base.freezeTitle) data.freezeTitle = true;
  if (base.notes) data.notes = base.notes;
  // A replace keeps the formulas whose column survives: the store's
  // recompute materializes their values over whatever the call passed for
  // those columns, so a formula always rules its column.
  if (base.calculated) {
    const kept = base.calculated.filter((v) => columns.includes(v.name));
    if (kept.length) data.calculated = kept;
  }
  // A replace keeps a Multiple Variables column's manual type (auto-detect
  // never overwrites a hand-set type); the auto types were re-detected
  // from the new values above.
  if (type === "multiple" && base.variableTypes) {
    const manual = Object.fromEntries(
      Object.entries(base.variableTypes).filter(([name, info]) => info.manual && columns.includes(name)),
    );
    if (Object.keys(manual).length) data.variableTypes = { ...data.variableTypes, ...manual };
  }
  // A replace keeps a Multiple Variables table's row-label source (seq 378):
  // the chosen label variable carries over when its column survives, and
  // drops with the column when it doesn't — the same clip-to-surviving
  // pattern as levelOrder/decimals. labelVariableOf still guards the read,
  // so a stale choice never labels points with analysis values.
  if (type === "multiple" && base.labelVariable && columns.includes(base.labelVariable)) {
    data.labelVariable = base.labelVariable;
  }
  // A replace keeps a Multiple Variables column's level order (seq 340):
  // the stored order carries over, clipped to the surviving columns, and
  // a level typed into the replacement appends at the end.
  if (type === "multiple" && base.levelOrder) {
    return refreshLevelOrder({ ...data, levelOrder: base.levelOrder });
  }
  return data;
}

/** Whether two orders list the same ids (a reorder that moved nothing). */
export const ordersEqual = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** `order` must list exactly `current` — same ids, any order — or a plain error naming the gap. */
export function checkExactOrder(job: McpJob, order: string[], current: string[], what: string): void {
  const missing = current.filter((id) => !order.includes(id));
  const extra = order.filter((id) => !current.includes(id));
  if (missing.length || extra.length) {
    const parts: string[] = [];
    if (missing.length) parts.push(`missing ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` (+${missing.length - 3} more)` : ""}`);
    if (extra.length) parts.push(`unknown ${extra.slice(0, 3).join(", ")}${extra.length > 3 ? ` (+${extra.length - 3} more)` : ""}`);
    throw jobErr(job, `has an order that does not list exactly ${what} (${current.length} items): ${parts.join("; ")}.`);
  }
  if (new Set(order).size !== order.length) {
    throw jobErr(job, `has an order listing an id twice — each child appears once.`);
  }
}

/** Wait for the store's monotonic `revision` to move past `before` (the
 *  v1.6 race fix, frontend half): a dispatch's commit — and the layout
 *  effects that keep `getState()` current — can land after two blind
 *  zero-timers under load, so the read-back branches wait on the revision
 *  instead of the clock. One macrotask per check is the yield that lets
 *  React run the commit; bounded, so a dispatch that never lands (a
 *  no-op, a harness that already applied it) falls through to the
 *  read-back, which errors plainly if the id still isn't there. Returns
 *  true when the revision moved, false on timeout. */
export async function waitForRevision(
  getRevision: () => number,
  before: number,
  timeoutMs = 2000,
): Promise<boolean> {
  if (getRevision() > before) return true;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (getRevision() > before) return true;
    if (Date.now() >= deadline) return false;
  }
}

/** After a dispatch, wait until the store has settled before a read-back:
 *  the revision wait when the hook provides it, else the two-macrotask
 *  flush (a harness driving the reducer synchronously provides neither —
 *  its state is already current). */
export async function settleAfterDispatch(deps: JobDeps, beforeRevision: number): Promise<void> {
  if (deps.flushUntilRevision) await deps.flushUntilRevision(beforeRevision);
  else await deps.flush?.();
}

