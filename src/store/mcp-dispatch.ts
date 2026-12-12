// The frontend half of the MCP dispatch channel (L0, GAP-1): what runs
// when Rust hands this window a job.
//
// A tool handler in Rust cannot run a store call or an analysis itself —
// the store, the runners and the writers live in this webview. So Rust
// enqueues a job (job id, target window, action, args) and wakes the
// window with an `mcp-run-job` event; this dispatcher claims the job once
// (`mcp_take_jobs` — the single claim path, CC-m6 once-only, same
// discipline as `r_ready`'s `sent` set), executes it, and reports
// completion via `mcp_complete_job` (sibling of `mcp_publish_result`).
// Jobs run one at a time per window, matching the webR serial queue —
// which is also what makes a cancel exact: only this job's R work is live,
// so a cancel maps to the `cancel_r` path (`cancelR()` below).
//
// `executeJob` is the extension point: future lanes add branches for
// their actions (store calls, save, graph builds, …) here. It takes its
// dependencies injected so the node test harness can drive it without a
// webview (see the L0 verification script in the lane dir).
import * as React from "react";
import { ANALYSES, runAnalysis } from "../stats";
import type { AnalysisParams, AnalysisResult, AnalysisType } from "../stats/types";
import { infoSheetsOf, resolveAnalysisParams } from "../lib/info-sheets";
import {
  SIMULATION_DISTRIBUTIONS,
  type SimulationDistribution,
  type SimulationSpec,
} from "../stats/types";
import { simulateTableData, validateSimulationSpec } from "../stats/simulation/simulate";
import { solveSampleSizePower, validateSampleSizeParams } from "../stats/sample-size-power";
import { repointCandidates } from "../lib/repoint-analysis";
import { parseProjectText, validateAnalysisParams } from "../lib/project-file";
import { fileName, fileTitle } from "../lib/paths";
import { importTabularFile } from "../lib/tabular-import";
import { extractMethod, foreignTemplateMessage, methodForTable, remapGraphOptions } from "../lib/template";
import { TEMPLATES, planTemplateApply, templateById } from "../lib/templates";
import { runScript } from "../lib/prism-script";
import type { WandReport } from "../lib/wand";
import { analysisOptionsForTable, analysisTypesOfferedForTable, countDataGroups, hasRowGroups, isAnalysisOffered } from "../views/analyses";
import {
  getPluginAnalysis,
  isPluginAnalysisId,
  listPluginAnalyses,
  resolveAnalysis,
  resolvePluginParamValues,
  runPluginAnalysisOnTable,
  type PluginAnalysisOutcome,
  type PluginAnalysisResult,
  type PluginParamValues,
} from "../plugins";
import {
  defaultDocumentIo,
  executeCloseProject,
  executeImportPrism,
  executeMergeProject,
  executeSaveProject,
  readFileWithTimeout,
  type DocumentDeps,
  type DocumentIo,
  type DocumentState,
  type MergeDeps,
} from "./mcp-document";
import {
  executeAddDrawingObject,
  executeApplyLayout,
  executeArrangeDrawingObjects,
  executeBuildGraph,
  executeCloneGraph,
  executeCreateFigure,
  executeCreateInfoSheet,
  executeDeleteDrawingObject,
  executeDeleteLayout,
  executeFreezeFigure,
  executeFreezeGraph,
  executeListLayouts,
  executeListRegenerableGraphs,
  executeRegenerateGraphs,
  executeRenameLayout,
  executeSaveLayout,
  executeUnifyGraphs,
  executeUpdateDrawingObject,
  executeUpdateFigure,
  executeUpdateGraph,
  executeUpdateInfoSheet,
  executeUpdateLayout,
  type GraphJobDeps,
} from "./mcp-graphs";
import {
  defaultExportIo,
  executeCopyGraphImage,
  executeCopyTable,
  executeExportAllGraphs,
  executeExportFigure,
  executeExportGraph,
  executeExportOffice,
  executeExportTableData,
  type ClipboardIo,
  type CopyGraphImageRenderer,
  type ExportIo,
  type ExportJobDeps,
} from "./mcp-export";
import { executeImportFcs, executeApplyFlowCompensation, executeTransformFlowParameter, executePopulationStats, executeCreateFlowGate, executeListFlowGates, executeApplyFlowGates, executeExportFlowWorkspace, executeExportFlowFcs, type FlowJobDeps } from "./mcp-flow";
import {
  executeActivateTab,
  executeCloseTab,
  executeListTabs,
  executeOpenTab,
  type TabsJobDeps,
} from "./mcp-tabs";
import {
  cancelR,
  isNative,
  mcpCompleteJob,
  mcpTakeJobs,
  onMcpCancelJob,
  onMcpRunJob,
  readDataBytes,
  readDataText,
  type McpJob,
} from "../native";
import { publishAnalysisResult, publishMcpSnapshotNow } from "./mcp-publish";
import { useProjectActions, useProjectStore } from "./use-project-store";
import type { ProjectTabInfo } from "./use-project-store";
import type { ProjectNode, RowGroup, TableData, TableType } from "./types";
import type { TableMove } from "./references";
import { groupsOf, isGrouped, isNested, leadOf, readTable, setColumns } from "../lib/dataset";
import type { FlowCompensationRef, FlowGatingRef, FlowSampleRef, FlowTransformRef } from "../flow/sample";
import {
  addCalculatedVariable,
  isCalculatedColumn,
  removeCalculatedVariable,
  setCalculatedFormula,
} from "../lib/calcvars";
import { seriesKeyOf } from "../lib/columns";
import {
  applyLinkedBlock,
  isLinkedSourcePath,
  linkedPasteKindOf,
  parseLinkedSource,
  refreshLinked,
  type LinkedPaste,
} from "../lib/linked-paste";
import { fillSeries, generateSeries, validateSeriesSpec, type SeriesMode } from "../lib/series";
import {
  addDataSet,
  dataSetsOf,
  dependentAnalyses,
  removeDataSet,
  reorderColumnOrder,
  reorderDataSet,
} from "../lib/dataset-manager";
import { entryLevelKeys, isVariableType, refreshLevelOrder, setLevelOrder, setVariableType, variableTypesOf } from "../lib/variable-types";
import { decimalPlacesOf, decimalsSupported, setDecimalPlaces } from "../lib/decimal-format";
import { SUMMARY_FORMATS, summaryFormatOf, summarySubcolumns, type SummaryFormat } from "../lib/summary-format";
import {
  CELL_BACKGROUND_COLORS,
  CELL_BACKGROUND_LABELS,
  isCellBackgroundColor,
  resultCellBackgroundKey,
  type CellBackgroundColor,
} from "../lib/cell-colors";
import {
  isDateUnit,
  isXColumnFormat,
  parseDateCell,
  type XColumnFormat,
  type XConversion,
} from "../lib/date-time";
import {
  applySummaryFormat,
  applySummaryFormatNested,
  applySummaryFormatXY,
  changeXFormat,
  columnsDeleted,
  columnsInserted,
  convertCommaDecimals,
  deleteColumns,
  deleteRows,
  growRowGroups,
  hasCommaDecimals,
  insertColumns,
  insertRows,
  renameColumn,
  renameGroup,
  rowsDeleted,
  rowsInserted,
  setCellBackground,
  shiftRowGroupsForDelete,
  transposeBlock,
  writeBlock,
  xFormatOf,
  type ConvertToNestedSpec,
} from "../views/tables/table-data";
import { TABLES } from "../views/tables/index";

/** What one job's execution reports: the outcome, and what it created. */
export interface JobCompletion {
  result: unknown;
  created?: Record<string, unknown>;
}

/** What `executeJob` needs from the app, injected so tests can drive it
 *  without a webview. */
export interface JobDeps {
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
    createTableWithData: (tableType: TableType, data: TableData, name: string) => void;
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
    /** Saved layouts (seq 459, surfaced seq 634). */
    saveLayout: NonNullable<GraphJobDeps["saveLayout"]>;
    applyLayout: NonNullable<GraphJobDeps["applyLayout"]>;
    renameLayout: NonNullable<GraphJobDeps["renameLayout"]>;
    updateLayout: NonNullable<GraphJobDeps["updateLayout"]>;
    deleteLayout: NonNullable<GraphJobDeps["deleteLayout"]>;
    /** Tabs (TITER-468, surfaced seq 468). */
    getTabEntries: () => ProjectTabInfo[];
    openTab: (duplicate?: boolean) => string;
    closeTab: (tabId: string) => void;
    activateTab: (tabId: string) => void;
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
function toDocumentDeps(deps: JobDeps): DocumentDeps {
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
function toGraphDeps(deps: JobDeps): GraphJobDeps {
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
function toMergeDeps(deps: JobDeps): MergeDeps {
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
function toFlowDeps(deps: JobDeps): FlowJobDeps {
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
function toTabsDeps(deps: JobDeps): TabsJobDeps {
  const a = deps.actions;
  return {
    getTabEntries: a?.getTabEntries,
    openTab: a?.openTab,
    closeTab: a?.closeTab,
    activateTab: a?.activateTab,
    flush: deps.flush,
    document: toDocumentDeps(deps),
  };
}

/** The export jobs' deps, from the job deps — exports read state and
 *  write a file, so they need no store actions, only the file IO. */
function toExportDeps(deps: JobDeps): ExportJobDeps {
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
function optString(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error(`Job argument “${name}” must be a string.`);
  return value;
}

/** A job arg that must be a non-empty string. */
function reqString(value: unknown, name: string): string {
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

/** `job (action)` prefix for the table branches' plain-language errors. */
const jobErr = (job: McpJob, message: string) => new Error(`Job ${job.job_id} (${job.action}) ${message}`);

/** The table branches' store actions — a job without them cannot run. */
function tableActions(job: McpJob, deps: JobDeps): NonNullable<JobDeps["actions"]> {
  if (!deps.actions) throw jobErr(job, "needs the project actions — this dispatcher was built without them.");
  return deps.actions;
}

/** One arg, as a string — missing or the wrong type is a plain error. */
function argString(job: McpJob, args: unknown, key: string): string {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (typeof value !== "string" || !value) throw jobErr(job, `needs a ${key} string.`);
  return value;
}

/** One optional arg, as a string — present but the wrong type is an error. */
function argOptString(job: McpJob, args: unknown, key: string): string | undefined {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw jobErr(job, `needs ${key} to be a string.`);
  return value;
}

/** One arg, as a non-negative integer — missing, fractional or negative is an error. */
function argInt(job: McpJob, args: unknown, key: string, fallback?: number): number {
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
function argBool(job: McpJob, args: unknown, key: string): boolean {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (typeof value !== "boolean") throw jobErr(job, `needs ${key} to be true or false.`);
  return value;
}

/** One optional arg, as a boolean — missing takes `fallback`. */
function argOptBool(job: McpJob, args: unknown, key: string, fallback: boolean): boolean {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") throw jobErr(job, `needs ${key} to be true or false.`);
  return value;
}

/** One optional arg, as a finite number — present but not a number is an error. */
function argOptNumber(job: McpJob, args: unknown, key: string): number | undefined {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw jobErr(job, `needs ${key} to be a number, not ${JSON.stringify(value)}.`);
  }
  return value;
}

/** One arg, as an array of strings — missing or mistyped is an error. */
function argStringArray(job: McpJob, args: unknown, key: string): string[] {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    throw jobErr(job, `needs ${key} to be an array of strings.`);
  }
  return value as string[];
}

/** One optional arg, as an array of strings — present but mistyped is an error. */
function argOptStringArray(job: McpJob, args: unknown, key: string): string[] | undefined {
  const value = (args as Record<string, unknown> | null | undefined)?.[key];
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    throw jobErr(job, `needs ${key} to be an array of strings.`);
  }
  return value as string[];
}

/** The table type of a create-table job — one of the seven, spelled in full. */
function argTableType(job: McpJob, args: unknown): TableType {
  const value = argString(job, args, "table_type");
  if (!(TABLE_TYPES as string[]).includes(value)) {
    throw jobErr(job, `has no table type “${value}” — the types are ${TABLE_TYPES.join(", ")}.`);
  }
  return value as TableType;
}

/** The optional table type of an import-data-file job — omitted, the
 *  importer reads the type from the file (seq 606). */
function argOptTableType(job: McpJob, args: unknown): TableType | undefined {
  const value = argOptString(job, args, "table_type");
  if (value === undefined) return undefined;
  if (!(TABLE_TYPES as string[]).includes(value)) {
    throw jobErr(job, `has no table type “${value}” — the types are ${TABLE_TYPES.join(", ")}.`);
  }
  return value as TableType;
}

/** A table node, by id — a missing node, or a node of another kind, is a plain error. */
function tableNode(job: McpJob, state: ReturnType<JobDeps["getState"]>, tableId: string): ProjectNode {
  const node = state.nodes[tableId];
  if (!node) throw jobErr(job, `has no table with id “${tableId}” in this project. Ask titer_list_tables for the ids.`);
  if (node.type !== "table") {
    throw jobErr(job, `“${tableId}” is not a table (it is a ${node.type}).`);
  }
  return node;
}

/** A linked-paste source file's contents (Prism 11, seq 168): the injected
 *  reader, or the real native reads — text for delimited files, bytes for
 *  `.xlsx`. A source that can't be read is a plain error naming the file. */
async function readLinkedSource(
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
function anyNode(job: McpJob, state: ReturnType<JobDeps["getState"]>, nodeId: string): ProjectNode {
  const node = state.nodes[nodeId];
  if (!node) throw jobErr(job, `has no node with id “${nodeId}” in this project. Ask titer_list_projects for the ids.`);
  return node;
}

const plural = (n: number, word: string) => (n > 1 ? `${n} ${word}s` : word);

/** `count` empty rows, `width` columns wide. */
const emptyRows = (count: number, width: number): (string | null)[][] =>
  Array.from({ length: count }, () => Array<string | null>(width).fill(null));

/** One cell of a tool-supplied table: null, a string, or a finite number
 *  (written as its decimal text — the grid stores strings). An empty string
 *  reads as blank, as the grid writes it. Anything else is a plain error. */
function toolCell(job: McpJob, cell: unknown, where: string): string | null {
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
function groupedShape(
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
function nestedShape(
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
function detectSummaryFormat(suffixes: string[]): SummaryFormat | undefined {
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
 *  clears them). A fresh table (create) starts with none of those.
 */
function buildTableData(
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
  if (!base) return data;

  // A replace keeps what the call did not replace: the marks, the bands,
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
    if ((excludedIn as string[]).length) data.excluded = [...(excludedIn as string[])];
  } else if (base.excluded) {
    const kept = base.excluded.filter(onCell);
    if (kept.length) data.excluded = kept;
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
      colors[key] = value;
    }
    if (Object.keys(colors).length) data.cellBackgrounds = colors;
  } else if (base.cellBackgrounds) {
    const kept = Object.fromEntries(Object.entries(base.cellBackgrounds).filter(([k]) => onColorCell(k)));
    if (Object.keys(kept).length) data.cellBackgrounds = kept;
  }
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
const ordersEqual = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** `order` must list exactly `current` — same ids, any order — or a plain error naming the gap. */
function checkExactOrder(job: McpJob, order: string[], current: string[], what: string): void {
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
async function settleAfterDispatch(deps: JobDeps, beforeRevision: number): Promise<void> {
  if (deps.flushUntilRevision) await deps.flushUntilRevision(beforeRevision);
  else await deps.flush?.();
}

/** Execute one job. Throws with a plain-language message when the job
 *  cannot run — the dispatcher reports that as the job's error. */
export async function executeJob(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  switch (job.action) {
    case "noop":
      // The L0 stub: proves the Rust→frontend→Rust round-trip end to end.
      return { result: { ok: true } };
    case "list-plugin-analyses": {
      // M4: the installed plugin analyses, with their table applicability —
      // the discovery call before `titer_run_plugin_analysis`. Read-only
      // (no project state is touched), but it still runs as a job: the
      // registry lives in this webview, and jobs are the only bridge to it.
      return {
        result: {
          plugin_analyses: listPluginAnalyses().map((e) => ({
            id: e.id,
            plugin_id: e.pluginId,
            label: e.spec.label,
            ...(e.spec.description ? { description: e.spec.description } : {}),
            table_types: [...e.spec.tableTypes],
            min_columns: e.spec.minColumns,
          })),
        },
      };
    }
    case "create-plugin-analysis": {
      // M4: create the plugin analysis node (`titer_run_plugin_analysis`
      // awaits this job — creation is synchronous store work, so param
      // errors surface as tool errors — then enqueues `run-analysis`
      // separately, the same two-step shape as `titer_run_analysis`).
      const args = (job.args ?? {}) as {
        table_id?: unknown;
        analysis_id?: unknown;
        params?: unknown;
        name?: unknown;
      };
      const tableId = reqString(args.table_id, "table_id");
      const pluginId = reqString(args.analysis_id, "analysis_id");
      if (!isPluginAnalysisId(pluginId)) {
        throw new Error(
          `“${pluginId}” is not a plugin analysis id — pass a namespaced id (plugin:<plugin-id>:<analysis-id>). Ask titer_list_plugin_analyses for the installed ones.`,
        );
      }
      const resolved = resolveAnalysis(pluginId);
      if (!resolved || resolved.source !== "plugin") {
        throw new Error(
          `Unknown plugin analysis “${pluginId}”. Ask titer_list_plugin_analyses for the installed plugin analyses.`,
        );
      }
      const state = deps.getState();
      const table = state.nodes[tableId];
      if (!table || table.type !== "table") {
        throw new Error(`No table with id “${tableId}” in this project.`);
      }
      const data = table.data;
      const tableType = table.tableType;
      if (tableType === undefined) {
        throw new Error(`Table “${tableId}” has no table type recorded.`);
      }
      // The picker offers each test only for the table types it makes sense
      // on — the same gate, so an agent gets the valid list instead of a
      // runner error on data it cannot use.
      if (!isAnalysisOffered(pluginId, tableType, data)) {
        const pickerOffered = analysisOptionsForTable(tableType, data).map((o) => o.value);
        throw new Error(
          `“${pluginId}” is not offered for ${tableType} tables. ${tableType} tables offer: ${pickerOffered.join(", ")}.`,
        );
      }
      const entry = getPluginAnalysis(pluginId);
      if (!entry) {
        throw new Error(
          `Unknown plugin analysis “${pluginId}”. Ask titer_list_plugin_analyses for the installed plugin analyses.`,
        );
      }
      if (args.params !== undefined && (typeof args.params !== "object" || args.params === null || Array.isArray(args.params))) {
        throw new Error(`Job argument “params” must be an object of named parameters.`);
      }
      const resolvedParams = resolvePluginParamValues(
        entry.spec.parameters,
        (args.params ?? {}) as PluginParamValues,
      );
      if ("errors" in resolvedParams) throw new Error(resolvedParams.errors.join(" "));
      const create =
        deps.createPluginAnalysis ??
        (() => {
          throw new Error("This window can't create plugin analyses (no createPluginAnalysis).");
        });
      const id = create(tableId, pluginId, resolvedParams.values);
      const name = optString(args.name, "name");
      if (name !== undefined) {
        if (name === "") throw new Error(`Job argument “name” must not be empty.`);
        const rename =
          deps.renameNode ??
          (() => {
            throw new Error("This window can't rename nodes (no renameNode).");
          });
        rename(id, name);
      }
      return {
        result: { analysis_id: id, analysis_type: pluginId, table_id: tableId },
        created: { analysis_id: id, analysis_type: pluginId },
      };
    }
    case "create-analysis": {
      // L4: create the analysis node (the `titer_run_analysis` tool awaits
      // this job — creation is synchronous store work, so param errors
      // surface as tool errors — then enqueues `run-analysis` separately,
      // because a run is unbounded in time (GAP-6) and returns a job_id to
      // poll instead).
      const args = (job.args ?? {}) as {
        table_id?: unknown;
        analysis_type?: unknown;
        params?: unknown;
        name?: unknown;
      };
      const tableId = reqString(args.table_id, "table_id");
      const analysisType = reqString(args.analysis_type, "analysis_type");
      if (isPluginAnalysisId(analysisType)) {
        throw new Error(
          `“${analysisType}” is a plugin analysis — run it with titer_run_plugin_analysis, not titer_run_analysis.`,
        );
      }
      if (analysisType === "compare-many-groups") {
        throw new Error(
          "“compare-many-groups” is the picker's wizard value, not an analysis — pass a concrete type: \"anova\", \"kruskal-wallis\", \"rm-anova\" or \"friedman\".",
        );
      }
      if (analysisType === "interpolate") {
        throw new Error(
          "“interpolate” is the picker's wizard value, not an analysis — pass analysis_type \"nonlinear-regression\" with params.interpolate set.",
        );
      }
      if (!Object.hasOwn(ANALYSES, analysisType)) {
        throw new Error(
          `Unknown analysis type “${analysisType}”. Valid analysis types: ${Object.keys(ANALYSES).join(", ")}.`,
        );
      }
      const type = analysisType as AnalysisType;
      const state = deps.getState();
      const table = state.nodes[tableId];
      if (!table || table.type !== "table") {
        throw new Error(`No table with id “${tableId}” in this project.`);
      }
      // The picker offers each test only for the table types it makes sense
      // on — the same gate, so an agent gets the valid list instead of a
      // runner error on data it cannot use. The gate checks the CONCRETE
      // types the picker offers (analysisTypesOfferedForTable expands the
      // "compare-many-groups" meta entry to anova / kruskal-wallis /
      // rm-anova / friedman): the picker lists only the meta entry, the
      // Rust side rejects it, so checking the raw picker values left
      // those four tests offered on NO table type (BUG-14). The error
      // below still lists the picker values, meta entry included.
      const data = table.data;
      const tableType = table.tableType;
      if (tableType === undefined) {
        throw new Error(`Table “${tableId}” has no table type recorded.`);
      }
      const offered = analysisTypesOfferedForTable(tableType, data);
      const pickerOffered = analysisOptionsForTable(tableType, data).map((o) => o.value);
      // A nested t test compares exactly two groups: the `sets` the caller
      // chose, or the whole table when none were chosen (seq 246 — the gate
      // used to count the whole table even when `sets` named two groups on
      // a 3+ group table). This runs before the offered check: the picker
      // offers the test on ≥2-group tables now that the wizard asks which
      // two, so the offered check alone would let a wrong-sized selection
      // through to fail only at run time. A malformed `sets` falls back to
      // the whole-table count, so `validateAnalysisParams` below still
      // reports it properly.
      if (type === "nested-t-test" && tableType === "nested") {
        const rawSets = (args.params as { sets?: unknown } | null | undefined)?.sets;
        const selected =
          Array.isArray(rawSets) && rawSets.every((s) => typeof s === "string")
            ? (rawSets as string[])
            : undefined;
        const count =
          selected?.length && data
            ? groupsOf(setColumns(readTable(data), selected)).length
            : countDataGroups(data);
        if (count !== 2) {
          throw new Error(
            selected?.length
              ? `“nested-t-test” needs exactly 2 data groups — sets [${selected.map((s) => `“${s}”`).join(", ")}] select ${count} data group${count === 1 ? "" : "s"} on this table.`
              : `“nested-t-test” needs a Nested table with exactly 2 data groups — this table has ${countDataGroups(data)}.`,
          );
        }
      }
      if (!offered.includes(type)) {
        if (type === "three-way-anova" && !hasRowGroups(data)) {
          throw new Error("“three-way-anova” needs a Grouped table with at least 2 row bands — this table has none.");
        }
        if (type === "nested-t-test" && countDataGroups(data) !== 2) {
          throw new Error(
            `“nested-t-test” needs a Nested table with exactly 2 data groups — this table has ${countDataGroups(data)}.`,
          );
        }
        if (type === "nested-anova" && countDataGroups(data) < 3) {
          throw new Error(
            `“nested-anova” needs a Nested table with at least 3 data groups — this table has ${countDataGroups(data)}.`,
          );
        }
        const offeredLabel = (v: string) =>
          v === "compare-many-groups"
            ? "compare-many-groups (→ anova, kruskal-wallis, rm-anova, friedman)"
            : v === "interpolate"
              ? "interpolate (→ nonlinear-regression with params.interpolate)"
              : v;
        throw new Error(
          `“${type}” is not offered for ${tableType} tables. ${tableType} tables offer: ${pickerOffered.map(offeredLabel).join(", ")}.`,
        );
      }
      const { errors, params } = validateAnalysisParams(type, args.params);
      if (errors.length) throw new Error(errors.join(" "));
      const create =
        deps.createAnalysis ??
        (() => {
          throw new Error("This window can't create analyses (no createAnalysis).");
        });
      const id = create(tableId, type, params);
      const name = optString(args.name, "name");
      if (name !== undefined) {
        if (name === "") throw new Error(`Job argument “name” must not be empty.`);
        const rename =
          deps.renameNode ??
          (() => {
            throw new Error("This window can't rename nodes (no renameNode).");
          });
        rename(id, name);
      }
      return {
        result: { analysis_id: id, analysis_type: type, table_id: tableId },
        created: { analysis_id: id, analysis_type: type },
      };
    }
    case "run-analysis": {
      const args = (job.args as { analysis_id?: unknown; params?: unknown } | null | undefined) ?? {};
      const analysisId = args.analysis_id;
      if (typeof analysisId !== "string" || !analysisId) {
        throw new Error(`Job ${job.job_id} (run-analysis) has no analysis_id.`);
      }
      const state = deps.getState();
      const node = state.nodes[analysisId];
      if (!node || node.type !== "analysis") {
        throw new Error(`No analysis with id “${analysisId}” in this project.`);
      }
      if (node.frozen) {
        throw new Error(`Analysis “${node.name}” is frozen — unfreeze it before running it again.`);
      }
      // `titer_rerun_analysis` overrides: validated strictly (unknown or
      // out-of-range keys are rejected naming the valid choices, never
      // silently defaulted) and merged over the node's stored params —
      // then saved on the node, so the next run and the UI see them. An
      // orphaned analysis keeps its params (its source table is gone),
      // so overrides on one are refused here. The stored params
      // themselves are not re-validated: a file-loaded node may carry a
      // key this version doesn't know (FF-F12), which the runners ignore.
      let storedParams = node.analysisParams;
      const type = node.analysisType;
      // M4: a plugin node runs its plugin analysis (cached per table
      // version, as the first-party run is), not `runAnalysis`. Param
      // overrides are refused here — a plugin node's params change in the
      // app, not through a rerun; run it again with
      // `titer_run_plugin_analysis` for new params.
      if (node.pluginAnalysisId) {
        if (args.params !== undefined) {
          throw new Error(
            `Analysis “${node.name}” is a plugin analysis — its parameters can't be overridden here. Change them in the app, or run it again with titer_run_plugin_analysis.`,
          );
        }
        const pluginParent = node.parentId ? state.nodes[node.parentId] : undefined;
        const pluginData = pluginParent?.type === "table" ? pluginParent.data : undefined;
        if (!pluginData) {
          throw new Error(`Analysis “${node.name}” has no table to run on.`);
        }
        const pluginOutcome = await (deps.runPluginAnalysis ?? runPluginAnalysisOnTable)(
          node.pluginAnalysisId,
          pluginData,
          node.pluginAnalysisParams,
        );
        // A cancel that landed mid-run discards the outcome: publishing
        // or caching it would resurrect a result for a cancelled job
        // (state_q16_cancel_job — Rust purges the session entry on
        // cancel, and the drain's completion report is ignored there).
        if (deps.isJobCancelled?.(job.job_id)) {
          return { result: pluginOutcome, created: { analysis_id: analysisId } };
        }
        await (deps.publishResult ?? publishAnalysisResult)(analysisId, pluginOutcome);
        // Re-check after the publish await: a cancel that landed while
        // the publish was in flight must not re-cache the outcome the
        // cancel handler just purged — the pre-publish check above
        // cannot see it, and the cached copy would be republished by
        // the snapshot and served for a cancelled job.
        if (deps.isJobCancelled?.(job.job_id)) {
          return { result: pluginOutcome, created: { analysis_id: analysisId } };
        }
        if (!("error" in pluginOutcome)) deps.cacheAnalysisResult(analysisId, pluginOutcome);
        return { result: pluginOutcome, created: { analysis_id: analysisId } };
      }
      if (args.params !== undefined) {
        if (node.orphaned) {
          throw new Error(
            `Analysis “${node.name}” is orphaned (its table was deleted) — its parameters can't be changed.`,
          );
        }
        if (!type) {
          throw new Error(`Analysis “${node.name}” has no analysis type recorded.`);
        }
        const { errors, params: checked } = validateAnalysisParams(type, args.params);
        if (errors.length) throw new Error(errors.join(" "));
        const merged = { ...(storedParams ?? {}), ...(checked ?? {}) } as AnalysisParams;
        const setParams =
          deps.setAnalysisParams ??
          (() => {
            throw new Error("This window can't change analysis params (no setAnalysisParams).");
          });
        setParams(analysisId, merged);
        storedParams = merged;
      }
      const parent = node.parentId ? state.nodes[node.parentId] : undefined;
      const data = parent?.type === "table" ? parent.data : undefined;
      if (!type || !data) {
        throw new Error(`Analysis “${node.name}” has no table to run on.`);
      }
      // Info-constant hooks resolve live, exactly as the analysis view
      // does — a hook that can't resolve is an error, never a guessed number.
      const sheets = infoSheetsOf(state.nodes, state.rootOrder);
      const resolved = resolveAnalysisParams(storedParams, type, sheets);
      if ("error" in resolved) throw new Error(resolved.error);
      const outcome = await (deps.run ?? runAnalysis)(type, data, resolved.params);
      // A cancel that landed mid-run discards the outcome: publishing or
      // caching it would resurrect a result for a cancelled job
      // (state_q16_cancel_job — Rust purges the session entry on cancel,
      // and the drain's completion report is ignored there).
      if (deps.isJobCancelled?.(job.job_id)) {
        return { result: outcome, created: { analysis_id: analysisId } };
      }
      // Await the publish: the result must be in the server's map before
      // this job reports done, or a follow-up `titer_read_results` can see
      // "not_computed" (v1.6 F7).
      await (deps.publishResult ?? publishAnalysisResult)(analysisId, outcome);
      // Re-check after the publish await: a cancel that landed while
      // the publish was in flight must not re-cache the outcome the
      // cancel handler just purged — the pre-publish check above
      // cannot see it, and the cached copy would be republished by
      // the snapshot and served for a cancelled job.
      if (deps.isJobCancelled?.(job.job_id)) {
        return { result: outcome, created: { analysis_id: analysisId } };
      }
      if (!("error" in outcome)) deps.cacheAnalysisResult(analysisId, outcome);
      return { result: outcome, created: { analysis_id: analysisId } };
    }
    case "freeze-analysis": {
      // L4: `setAnalysisFrozen` — a frozen result survives later data edits;
      // unfreezing re-runs on next read (the analysis view's behaviour, not
      // this job's: nothing re-runs here).
      const args = (job.args ?? {}) as { analysis_id?: unknown; frozen?: unknown };
      const analysisId = reqString(args.analysis_id, "analysis_id");
      if (typeof args.frozen !== "boolean") {
        throw new Error(`Job argument “frozen” must be true or false.`);
      }
      const state = deps.getState();
      const node = state.nodes[analysisId];
      if (!node || node.type !== "analysis") {
        throw new Error(
          node
            ? `“${analysisId}” is not an analysis (it is a ${node.type}).`
            : `No analysis with id “${analysisId}” in this project.`,
        );
      }
      if (node.orphaned) {
        throw new Error(
          `Analysis “${node.name}” is orphaned (its table was deleted) — orphaned analyses can't be frozen.`,
        );
      }
      const freeze =
        deps.setAnalysisFrozen ??
        (() => {
          throw new Error("This window can't freeze analyses (no setAnalysisFrozen).");
        });
      freeze(analysisId, args.frozen);
      return {
        result: { project_id: job.project_id, analysis_id: analysisId, frozen: args.frozen },
        created: { analysis_id: analysisId },
      };
    }
    case "set-result-cell-background": {
      // Prism's paint-bucket for results tables (seq 325): one cell of one
      // results table, one of the 8 colors, or null to clear it. The color
      // attaches to the (section, row, column) address, so it survives a
      // recompute while the table's shape holds. A frozen or orphaned
      // analysis can still be painted — the color is presentation only,
      // and painting never re-runs the analysis.
      const args = (job.args ?? {}) as {
        analysis_id?: unknown;
        section?: unknown;
        row?: unknown;
        col?: unknown;
        color?: unknown;
      };
      const analysisId = reqString(args.analysis_id, "analysis_id");
      const section = reqString(args.section, "section");
      if (typeof args.row !== "number" || !Number.isInteger(args.row) || args.row < 0) {
        throw new Error(`Job argument “row” must be a whole number, at least 0.`);
      }
      if (typeof args.col !== "number" || !Number.isInteger(args.col) || args.col < 0) {
        throw new Error(`Job argument “col” must be a whole number, at least 0.`);
      }
      const color = args.color === undefined || args.color === null ? null : args.color;
      if (color !== null && !isCellBackgroundColor(color)) {
        throw new Error(
          `Job argument “color” must be one of ${CELL_BACKGROUND_COLORS.join(", ")}, or null to clear.`,
        );
      }
      const state = deps.getState();
      const node = state.nodes[analysisId];
      if (!node || node.type !== "analysis") {
        throw new Error(
          node
            ? `“${analysisId}” is not an analysis (it is a ${node.type}).`
            : `No analysis with id “${analysisId}” in this project.`,
        );
      }
      const paint =
        deps.setResultCellBackground ??
        (() => {
          throw new Error("This window can't paint results cells (no setResultCellBackground).");
        });
      paint(analysisId, resultCellBackgroundKey(section, args.row, args.col), color);
      return {
        result: {
          project_id: job.project_id,
          analysis_id: analysisId,
          section,
          row: args.row,
          col: args.col,
          color,
        },
      };
    }
    case "freeze-table": {
      // `setTableFrozen` — a frozen table can't be edited until unfrozen
      // (seq 165); freezing is idempotent, unfreezing restores edits.
      const args = (job.args ?? {}) as { table_id?: unknown; frozen?: unknown };
      const tableId = reqString(args.table_id, "table_id");
      if (typeof args.frozen !== "boolean") {
        throw new Error(`Job argument “frozen” must be true or false.`);
      }
      const state = deps.getState();
      const node = state.nodes[tableId];
      if (!node || node.type !== "table") {
        throw new Error(
          node
            ? `“${tableId}” is not a table (it is a ${node.type}).`
            : `No table with id “${tableId}” in this project.`,
        );
      }
      const freeze =
        deps.setTableFrozen ??
        (() => {
          throw new Error("This window can't freeze tables (no setTableFrozen).");
        });
      freeze(tableId, args.frozen);
      // The commit has to land before this job returns (v1.6 race fix):
      // the next job reads the table through getState(), and without the
      // wait it would still see the table unfrozen and let an edit through.
      await settleAfterDispatch(deps, state.revision);
      return {
        result: { project_id: job.project_id, table_id: tableId, frozen: args.frozen },
        created: { table_id: tableId },
      };
    }
    case "clone-analysis":
    case "clone-figure": {
      // seq 236: one sheet, nothing else — the generic `duplicateNode`
      // store action. Tables and graphs already have their own clone
      // tools (duplicate_table_family / clone_graph).
      const kind = job.action === "clone-analysis" ? "analysis" : "figure";
      const argName = kind === "analysis" ? "analysis_id" : "figure_id";
      const actions = tableActions(job, deps);
      const nodeId = argString(job, job.args, argName);
      const state = deps.getState();
      const node = state.nodes[nodeId];
      if (!node) throw jobErr(job, `no ${kind} with id “${nodeId}” in this project.`);
      if (node.type !== kind) throw jobErr(job, `“${node.name}” is a ${node.type}, not a ${kind}.`);
      const before = new Set(Object.keys(state.nodes));
      const beforeRevision = state.revision;
      actions.duplicateNode(nodeId);
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      const createdId = Object.keys(after.nodes).find((id) => !before.has(id));
      if (!createdId) {
        throw jobErr(
          job,
          `duplicated the ${kind} but its id could not be read back — ask titer_list_projects for the new ${kind}.`,
        );
      }
      return {
        result: { project_id: job.project_id, [`${kind}_id`]: createdId },
        created: { [`${kind}_id`]: createdId },
      };
    }
    case "repoint-analysis": {
      // seq 242: move an orphaned analysis under a table that offers its
      // test — the saved results stay until the re-run lands. The table
      // must offer the test, or the error names the tables that do.
      const actions = tableActions(job, deps);
      const analysisId = argString(job, job.args, "analysis_id");
      const tableId = argString(job, job.args, "table_id");
      const state = deps.getState();
      const node = state.nodes[analysisId];
      if (!node || node.type !== "analysis") {
        throw jobErr(
          job,
          node
            ? `“${analysisId}” is not an analysis (it is a ${node.type}).`
            : `No analysis with id “${analysisId}” in this project.`,
        );
      }
      if (!node.orphaned) {
        throw jobErr(job, `“${node.name}” is not orphaned — only an orphaned analysis can be re-pointed.`);
      }
      const table = state.nodes[tableId];
      if (!table || table.type !== "table") {
        throw jobErr(
          job,
          table
            ? `“${tableId}” is not a table (it is a ${table.type}).`
            : `No table with id “${tableId}” in this project.`,
        );
      }
      const candidates = repointCandidates(node, state.nodes);
      if (!candidates.some((t) => t.id === tableId)) {
        throw jobErr(
          job,
          candidates.length === 0
            ? `table “${table.name}” doesn't offer the ${node.analysisType} test — and no table in this project does.`
            : `table “${table.name}” doesn't offer the ${node.analysisType} test — the tables that do are: ${candidates
                .map((t) => `“${t.name}”`)
                .join(", ")}.`,
        );
      }
      const beforeRevision = state.revision;
      actions.repointAnalysis(analysisId, tableId);
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      if (after.nodes[analysisId]?.parentId !== tableId) {
        throw jobErr(job, `re-pointed “${node.name}” but its table could not be read back — ask titer_list_projects for the analysis.`);
      }
      return {
        result: { project_id: job.project_id, analysis_id: analysisId, table_id: tableId, table_name: table.name },
      };
    }
    case "save-project": {
      // L2: write the project (GAP-4 — the TS writers build the bytes, Rust
      // only ever wrote them) and mark it saved. The job's result is the
      // tool's output.
      const args = (job.args ?? {}) as { path?: unknown; format?: unknown };
      return executeSaveProject(
        toDocumentDeps(deps),
        { path: optString(args.path, "path"), format: optString(args.format, "format") },
        job.project_id,
      );
    }
    case "import-prism": {
      // L2: read a Prism file and load it as this window's project — the
      // same as File ▸ Import Prism File, minus the dialog.
      const args = (job.args ?? {}) as { path?: unknown };
      return executeImportPrism(toDocumentDeps(deps), { path: reqString(args.path, "path") }, job.project_id);
    }
    case "import-data-file": {
      // seq 155 MCP coverage: import a data file (.csv / .tsv / .txt /
      // .dat / .prn / .xlsx) as a NEW table in this project — the same parsers as
      // File ▸ Import Data File…, minus the dialog. Unlike the UI, it
      // never appends to the active table: MCP never prompts, so the
      // append choice can't be asked — the import always makes a table.
      const actions = tableActions(job, deps);
      const path = argString(job, job.args, "path");
      const name = argOptString(job, job.args, "name");
      if (name !== undefined && !name.trim()) throw jobErr(job, "needs a non-empty name.");
      // seq 606: the caller may name the table type outright (a kinetic
      // read is an XY table); omitted, only a first column headed "X"
      // makes XY — the importer does NOT sniff a time column here (seq
      // 612: a time-course file needs a Column table for ANOVA as well as
      // an XY table for regression, and the one-shot MCP import must not
      // force the XY shape). The Import dialog still sniffs time.
      const forcedTableType = argOptTableType(job, job.args);
      const ext = path.split(/[\\/]/).pop()?.split(".").pop()?.toLowerCase() ?? "";
      if (ext !== "csv" && ext !== "tsv" && ext !== "txt" && ext !== "dat" && ext !== "prn" && ext !== "xlsx") {
        throw jobErr(
          job,
          `“${fileName(path)}” is not a data file — import a .csv, .tsv, .txt, .dat, .prn or .xlsx file.`,
        );
      }
      const io = deps.io ?? defaultDocumentIo;
      let table;
      try {
        const content =
          ext === "xlsx"
            ? await readFileWithTimeout(() => io.readDataBytes(path), path)
            : await readFileWithTimeout(() => io.readDataText(path), path);
        table = await importTabularFile(path, content, forcedTableType, false);
      } catch (err) {
        if (err instanceof Error && err.message.includes("couldn't be read in time")) throw err;
        throw new Error(err instanceof Error ? err.message : String(err));
      }
      const tableName = name?.trim() ? name.trim() : fileTitle(path);
      const preState = deps.getState();
      const before = new Set(preState.rootOrder);
      const beforeRevision = preState.revision;
      actions.createTableWithData(table.tableType, table.data, tableName);
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      const createdId =
        after.activeNodeId && !before.has(after.activeNodeId) && after.nodes[after.activeNodeId]?.type === "table"
          ? after.activeNodeId
          : after.rootOrder.find((id) => !before.has(id) && after.nodes[id]?.type === "table");
      if (!createdId) {
        throw jobErr(job, "imported the file but its table id could not be read back — ask titer_list_tables for the new table.");
      }
      const created = after.nodes[createdId]!;
      return {
        result: {
          project_id: job.project_id,
          table_id: createdId,
          name: created.name,
          table_type: TABLES[table.tableType].label,
          rows: created.data?.rows.length ?? 0,
          data_columns: (created.data?.columns.length ?? 1) - 1,
          notes: table.notes,
        },
        created: { table_id: createdId },
      };
    }
    case "import-fcs": {
      // FlowJo (seq 443, F1c): import one FCS file as a sample node.
      // The Rust reader parses it into the event store; the executor
      // only adds the node and returns the summary (never event arrays).
      // Opt-in: the executor refuses while the flow toggle is off.
      const args = (job.args ?? {}) as { path?: unknown; sample_id?: unknown; name?: unknown; dataset?: unknown };
      return executeImportFcs(toFlowDeps(deps), args, job.project_id);
    }
    case "apply-flow-compensation": {
      // FlowJo (seq 447, F2a): apply a spillover matrix to a sample's
      // stored events. The executor resolves the matrix (file / CSV /
      // explicit), applies it in the store, and records it on the node.
      // Opt-in: the executor refuses while the flow toggle is off.
      const args = (job.args ?? {}) as {
        sample_id?: unknown;
        source?: unknown;
        fluorochromes?: unknown;
        matrix?: unknown;
        matrix_csv?: unknown;
      };
      return executeApplyFlowCompensation(toFlowDeps(deps), args, job.project_id);
    }
    case "transform-flow-parameter": {
      // FlowJo (seq 448, F2b): apply one display transform to one
      // parameter of a loaded sample. The Rust store rewrites the column
      // in place; the executor records the transform on the sample node
      // and returns the before/after stats (never event arrays).
      // Opt-in: the executor refuses while the flow toggle is off, and a
      // parameter that already carries a transform is refused too.
      const args = (job.args ?? {}) as {
        sample_id?: unknown;
        parameter?: unknown;
        kind?: unknown;
        params?: unknown;
      };
      return executeTransformFlowParameter(toFlowDeps(deps), args, job.project_id);
    }
    case "flow-population-stats": {
      // FlowJo (seq 449, F2c): per-population statistics for a sample as
      // an ordinary table node — counts, frequencies, medians/MFIs,
      // geo-mean, CV, robust CV/SD, percentiles per gated population.
      // Opt-in: the executor refuses while the flow toggle is off.
      const args = (job.args ?? {}) as { sample_id?: unknown; populations?: unknown; name?: unknown };
      return executePopulationStats(toFlowDeps(deps), args, job.project_id);
    }
    case "create-flow-gate": {
      // FlowJo (seq 450, F3): create one gate (population) on a sample's
      // gating tree. Opt-in: the executor refuses while the flow toggle
      // is off.
      const args = (job.args ?? {}) as { sample_id?: unknown; population?: unknown };
      return executeCreateFlowGate(toFlowDeps(deps), args, job.project_id);
    }
    case "list-flow-gates": {
      // FlowJo (seq 450, F3): list a sample's gating tree. Opt-in: the
      // executor refuses while the flow toggle is off.
      const args = (job.args ?? {}) as { sample_id?: unknown };
      return executeListFlowGates(toFlowDeps(deps), args, job.project_id);
    }
    case "apply-flow-gates": {
      // FlowJo (seq 450, F3): evaluate a sample's gating tree over the
      // event store and return per-population counts. Opt-in: the
      // executor refuses while the flow toggle is off.
      const args = (job.args ?? {}) as { sample_id?: unknown };
      return executeApplyFlowGates(toFlowDeps(deps), args, job.project_id);
    }
    case "export-flow-workspace": {
      // FlowJo (F3-wsp): export flow samples as a FlowJo v10 `.wsp`
      // workspace — one group, the gating tree per sample, compensation
      // + transforms, per-population statistics when computable. The
      // path is resolved by Rust (beside the project file, or <Documents>
      // / Titer Exports); the executor writes through the export IO.
      // Opt-in: the executor refuses while the flow toggle is off.
      const args = (job.args ?? {}) as { sample_ids?: unknown; path?: unknown; group_name?: unknown };
      return executeExportFlowWorkspace(toFlowDeps(deps), args, job.project_id);
    }
    case "export-flow-fcs": {
      // FlowJo (seq 635): export one gated population (or the whole
      // sample) as a new FCS 3.1 file — base columns (compensated when
      // applied, else raw), source spillover preserved. The path is
      // resolved by Rust (beside the project file, or <Documents>
      // / Titer Exports). Opt-in: the executor refuses while the flow
      // toggle is off.
      const args = (job.args ?? {}) as { sample_id?: unknown; population_id?: unknown; path?: unknown };
      return executeExportFlowFcs(toFlowDeps(deps), args, job.project_id);
    }
    case "merge-project": {
      // Seq 180: read another project file and append its sheets to this
      // one — the same as File ▸ Merge, minus the dialog. Unlike an
      // import, this never discards the project.
      const args = (job.args ?? {}) as { path?: unknown };
      return executeMergeProject(toMergeDeps(deps), { path: reqString(args.path, "path") }, job.project_id);
    }
    case "close-project": {
      // L2: settle the save question, then arm the close bypass — Rust
      // closes the window once this job reports done. A dirty project with
      // no `save` answers `needs_confirm` instead of closing.
      const args = (job.args ?? {}) as { save?: unknown };
      return executeCloseProject(toDocumentDeps(deps), { save: optString(args.save, "save") }, job.project_id);
    }
    case "create-table": {
      const actions = tableActions(job, deps);
      const type = argTableType(job, job.args);
      const name = argOptString(job, job.args, "name");
      if (name !== undefined && !name.trim()) throw jobErr(job, "needs a non-empty name.");
      const hasColumns = (job.args as Record<string, unknown> | null | undefined)?.columns !== undefined;
      const hasRows = (job.args as Record<string, unknown> | null | undefined)?.rows !== undefined;
      const preState = deps.getState();
      const before = new Set(preState.rootOrder);
      const beforeRevision = preState.revision;
      if (!hasColumns && !hasRows) {
        // The empty table of that type — Table ▸ New Table, with its defaults.
        if (name !== undefined) actions.createTableWithData(type, TABLES[type].defaultData(), name);
        else actions.createTable(type);
      } else {
        if (!hasColumns || !hasRows) {
          throw jobErr(job, "needs columns and rows together — pass both, or neither for an empty table.");
        }
        const data = buildTableData(job, type, (job.args as Record<string, unknown>).columns, (job.args as Record<string, unknown>).rows, undefined, undefined, (job.args as Record<string, unknown>).row_groups);
        actions.createTableWithData(type, data, name ?? "Table");
      }
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      const createdId =
        after.activeNodeId && !before.has(after.activeNodeId) && after.nodes[after.activeNodeId]?.type === "table"
          ? after.activeNodeId
          : after.rootOrder.find((id) => !before.has(id) && after.nodes[id]?.type === "table");
      if (!createdId) {
        throw jobErr(job, "created the table but its id could not be read back — ask titer_list_tables for the new table.");
      }
      const created = after.nodes[createdId]!;
      const rows = created.data?.rows.length ?? 0;
      const dataColumns = (created.data?.columns.length ?? 1) - 1;
      return {
        result: {
          project_id: job.project_id,
          table_id: createdId,
          name: created.name,
          table_type: TABLES[type].label,
          rows,
          data_columns: dataColumns,
        },
        created: { table_id: createdId },
      };
    }
    case "write-table": {
      const actions = tableActions(job, deps);
      const tableId = argString(job, job.args, "table_id");
      const node = tableNode(job, deps.getState(), tableId);
      if (node.frozen) {
        throw jobErr(job, `Table “${node.name}” is frozen — unfreeze it before writing to it.`);
      }
      const type = node.tableType ?? "column";
      const columns = (job.args as Record<string, unknown> | null | undefined)?.columns;
      const rows = (job.args as Record<string, unknown> | null | undefined)?.rows;
      if (columns === undefined || rows === undefined) {
        throw jobErr(job, "needs columns and rows (the whole table).");
      }
      // BUG-17: a whole-data replace with zero rows would silently erase
      // the table's data and report success. Empty tables are made with
      // titer_create_table (omit columns and rows) and emptied with
      // titer_edit_table delete-rows — never here.
      if (Array.isArray(rows) && rows.length === 0) {
        throw jobErr(
          job,
          "needs rows to be a non-empty array — writing zero rows would erase the table's data. To empty a table, delete its rows with titer_edit_table (delete-rows); to start a new empty table, use titer_create_table with no columns or rows.",
        );
      }
      const label = argOptString(job, job.args, "label") ?? "Edit Table";
      const excluded = (job.args as Record<string, unknown> | null | undefined)?.excluded;
      const rowGroups = (job.args as Record<string, unknown> | null | undefined)?.row_groups;
      const cellBackgrounds = (job.args as Record<string, unknown> | null | undefined)?.cell_backgrounds;
      const data = buildTableData(job, type, columns, rows, node.data, excluded, rowGroups, cellBackgrounds);
      if (JSON.stringify(data) === JSON.stringify(node.data)) {
        // The same table back: no undo step, no dirty flag.
        return {
          result: {
            project_id: job.project_id,
            table_id: tableId,
            rows: data.rows.length,
            data_columns: data.columns.length - 1,
          },
        };
      }
      actions.updateTable(tableId, data, label);
      await deps.flush?.();
      return {
        result: {
          project_id: job.project_id,
          table_id: tableId,
          rows: data.rows.length,
          data_columns: data.columns.length - 1,
        },
      };
    }
    case "edit-table": {
      const actions = tableActions(job, deps);
      const tableId = argString(job, job.args, "table_id");
      const op = argString(job, job.args, "op");
      const state = deps.getState();
      const beforeRevision = state.revision;
      const node = tableNode(job, state, tableId);
      if (node.frozen) {
        throw jobErr(job, `Table “${node.name}” is frozen — unfreeze it before editing it.`);
      }
      const type = node.tableType ?? "column";
      const data = node.data ?? { columns: ["Title"], rows: [] };
      // One grid-menu op: a new TableData via the table-data.ts helpers,
      // the Undo label the grid uses, and the `move` that lets the table's
      // analyses and graphs follow renames and row moves. `next === data`
      // is a helper refusing the op — a plain error, never a silent no-op
      // dispatch (which would still cost an undo step).
      let next: TableData | null = null;
      let label = "";
      let move: TableMove | undefined;
      switch (op) {
        case "insert-rows": {
          const at = argInt(job, job.args, "at");
          const count = argInt(job, job.args, "count", 1);
          if (count < 1) throw jobErr(job, "needs count to be at least 1.");
          if (at > data.rows.length) {
            throw jobErr(job, `has no row ${at} to insert above — the table holds ${data.rows.length} stored rows.`);
          }
          label = `Insert ${plural(count, "Row")}`;
          move = { rows: rowsInserted(at, count) };
          next =
            at < data.rows.length
              ? insertRows(data, at, count)
              : {
                  ...data,
                  rows: [...data.rows, ...emptyRows(count, data.columns.length)],
                  rowGroups: data.rowGroups ? growRowGroups(data.rowGroups, count) : undefined,
                };
          break;
        }
        case "delete-rows": {
          const at = argInt(job, job.args, "at");
          const count = argInt(job, job.args, "count", 1);
          if (count < 1) throw jobErr(job, "needs count to be at least 1.");
          if (at >= data.rows.length) {
            throw jobErr(job, `has no row ${at} to delete — the table holds ${data.rows.length} stored rows.`);
          }
          const n = Math.min(count, data.rows.length - at);
          label = `Delete ${plural(n, "Row")}`;
          move = { rows: rowsDeleted(at, n) };
          next = deleteRows(data, at, n);
          break;
        }
        case "insert-columns": {
          if (isGrouped(data) || isNested(data)) {
            throw jobErr(job, "cannot insert a column into a grouped or nested table — its columns come from its groups, not from inserts.");
          }
          const at = argInt(job, job.args, "at");
          const count = argInt(job, job.args, "count", 1);
          if (count < 1) throw jobErr(job, "needs count to be at least 1.");
          if (at < 1 || at > data.columns.length) {
            throw jobErr(job, `has no column ${at} to insert before — columns run 1 to ${data.columns.length} (column 0 is the row titles).`);
          }
          label = `Insert ${plural(count, "Column")}`;
          next = insertColumns(data, at, count, type);
          // TITER-588 follow-up 4: the insertion carries its column-move,
          // so a fit pinned at or after the insertion point shifts with its
          // column — without it the fit keeps the old slot, which the column
          // that moved into it silently rebinds it to.
          move = columnsInserted(data, at, count);
          break;
        }
        case "delete-columns": {
          if (isGrouped(data) || isNested(data)) {
            throw jobErr(job, "cannot delete a column from a grouped or nested table — its columns come from its groups, not from deletes.");
          }
          const at = argInt(job, job.args, "at");
          const count = argInt(job, job.args, "count", 1);
          if (count < 1) throw jobErr(job, "needs count to be at least 1.");
          if (at < 1 || at >= data.columns.length) {
            throw jobErr(job, `has no column ${at} to delete — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`);
          }
          next = deleteColumns(data, at, count);
          if (next === data) throw jobErr(job, "cannot delete the table's last data column — a table keeps at least one.");
          // TITER-588 follow-up 3: the deletion carries its column-move, so
          // a fit pinned to a deleted column is orphaned and survivors
          // remap — without it the fit keeps the old slot, which a
          // same-titled surviving column silently rebinds it to.
          move = columnsDeleted(data, at, count);
          label = `Delete ${plural(data.columns.length - next.columns.length, "Column")}`;
          break;
        }
        case "rename-column": {
          const column = argInt(job, job.args, "column");
          const name = argString(job, job.args, "name");
          if (column >= data.columns.length) {
            throw jobErr(job, `has no column ${column} — the table has ${data.columns.length} columns (0 is the row titles).`);
          }
          const old = data.columns[column];
          if (name === old) break; // already that name: no-op success, no undo step
          if (!name.trim()) throw jobErr(job, "needs a non-empty column name.");
          if (data.columns.includes(name)) throw jobErr(job, `has a column named “${name}” already.`);
          label = "Rename Column";
          move = { renamed: { [old]: name } };
          next = renameColumn(data, column, name);
          if (next === data) throw jobErr(job, `cannot rename column ${column} to “${name}”.`);
          break;
        }
        case "rename-group": {
          if (!isGrouped(data) && !isNested(data)) {
            throw jobErr(job, "cannot rename a group — only grouped and nested tables have groups.");
          }
          const column = argInt(job, job.args, "column");
          const name = argString(job, job.args, "name");
          if (column < leadOf(data) || column >= data.columns.length) {
            throw jobErr(job, `has no group at column ${column} — the groups start at column ${leadOf(data)}.`);
          }
          const oldKey = seriesKeyOf(data.columns[column]);
          if (name === oldKey) break; // already that name: no-op success
          if (!name.trim() || name.includes(":")) {
            throw jobErr(job, "needs a non-empty group name without a “:” in it.");
          }
          if (data.columns.some((n) => seriesKeyOf(n) === name)) {
            throw jobErr(job, `has a group named “${name}” already.`);
          }
          label = "Rename Group";
          move = { renamed: { [oldKey]: name } };
          next = renameGroup(data, oldKey, name);
          if (next === data) throw jobErr(job, `cannot rename group “${oldKey}” to “${name}”.`);
          break;
        }
        case "exclude-cells":
        case "include-cells": {
          const include = op === "include-cells";
          const cells = argStringArray(job, job.args, "cells");
          if (cells.length === 0) throw jobErr(job, "needs at least one cell in cells.");
          const keys: string[] = [];
          for (const key of cells) {
            const [r, c] = /^\d+,\d+$/.test(key) ? key.split(",").map(Number) : [Infinity, Infinity];
            if (r >= data.rows.length || c >= data.columns.length || c < 1) {
              throw jobErr(job, `has a cell “${key}” outside the table (${data.rows.length} rows, ${data.columns.length} columns; column 0 is never excluded).`);
            }
            if (!include && data.rows[r][c] === null) {
              throw jobErr(job, `cannot exclude cell “${key}” — it holds no value, and an excluded empty cell would stay marked when a value is typed there later.`);
            }
            keys.push(`${r},${c}`);
          }
          label = include ? "Include in Analysis" : "Exclude from Analysis";
          const kept = new Set(data.excluded ?? []);
          for (const key of keys) {
            if (include) kept.delete(key);
            else kept.add(key);
          }
          const sorted = [...kept].sort((a, b) => {
            const [ar, ac] = a.split(",").map(Number);
            const [br, bc] = b.split(",").map(Number);
            return ar - br || ac - bc;
          });
          next = { ...data, excluded: sorted.length ? sorted : undefined };
          break;
        }
        case "set-cell-background": {
          // Prism's paint-bucket (seq 325): one cell, one of the 8 colors,
          // or null to clear it. A color is presentation only — the value
          // stays, and an empty cell or a row title (column 0) can be
          // painted too (a cell flagged to be filled in, a row flagged).
          const row = argInt(job, job.args, "at_row");
          const col = argInt(job, job.args, "at_col");
          if (row < 0 || row >= data.rows.length || col < 0 || col >= data.columns.length) {
            throw jobErr(
              job,
              `has no cell (${row}, ${col}) — the table holds ${data.rows.length} rows and ${data.columns.length} columns.`,
            );
          }
          const colorRaw = (job.args as Record<string, unknown> | null | undefined)?.color;
          const color = colorRaw === undefined || colorRaw === null ? null : colorRaw;
          if (color !== null && !isCellBackgroundColor(color)) {
            throw jobErr(
              job,
              `has color “${String(colorRaw)}” — the colors are ${CELL_BACKGROUND_COLORS.join(", ")}, or null to clear.`,
            );
          }
          label = color === null ? "Clear Cell Background Color" : `Cell Background Color: ${CELL_BACKGROUND_LABELS[color]}`;
          const painted = setCellBackground(data, { r0: row, r1: row, c0: col, c1: col }, color);
          if (painted !== data) next = painted; // already that color: no-op success, no undo step
          break;
        }
        case "freeze-title": {
          const frozen = argBool(job, job.args, "frozen");
          if ((data.freezeTitle ?? false) === frozen) break; // already that way: no-op success
          label = "Keep Visible";
          next = { ...data, freezeTitle: frozen ? true : undefined };
          break;
        }
        case "convert-comma-decimals": {
          if (!hasCommaDecimals(data)) break; // nothing to convert: no-op success
          label = "Convert Decimal Commas to Points";
          next = convertCommaDecimals(data);
          break;
        }
        case "paste-link": {
          // Linked paste (Prism 11, seq 168): paste a data file as a link at
          // (row, column) — the values land and the link is stored, so a
          // later refresh re-reads the file into the same region.
          const sourcePath = argString(job, job.args, "source_path");
          if (!isLinkedSourcePath(sourcePath)) {
            throw jobErr(job, `needs source_path to name a data file (.csv, .tsv, .txt or .xlsx), not “${sourcePath}”.`);
          }
          const row = argInt(job, job.args, "row", 0);
          const col = argInt(job, job.args, "column", 0);
          const autoUpdate = argOptBool(job, job.args, "auto_update", true);
          const kind = linkedPasteKindOf(sourcePath);
          const sourceName = fileName(sourcePath);
          const content = await readLinkedSource(job, deps, sourcePath, kind);
          let block: (string | null)[][];
          try {
            block = await parseLinkedSource(sourceName, content);
          } catch (err) {
            throw jobErr(job, err instanceof Error ? err.message : "couldn't be read as data.");
          }
          const width = block.reduce((w, r) => Math.max(w, r.length), 0);
          const link: LinkedPaste = {
            sourcePath,
            sourceName,
            kind,
            row,
            col,
            rows: block.length,
            cols: width,
            autoUpdate,
          };
          const res = applyLinkedBlock(data, link, block, type);
          if (res.changed) {
            label = "Paste Link";
            next = res.data;
            break;
          }
          // The values already match: still a link when there wasn't this one.
          if (JSON.stringify(data.linkedPaste) !== JSON.stringify(link)) {
            label = "Paste Link";
            next = { ...data, linkedPaste: link };
          }
          break;
        }
        case "remove-link": {
          // Linked paste (Prism 11, seq 168): the values stay, the link goes.
          if (!data.linkedPaste) {
            throw jobErr(job, "has no linked paste to remove — paste a file as a link first (paste-link).");
          }
          label = "Break Link";
          next = { ...data, linkedPaste: undefined };
          break;
        }
        case "set-summary-format": {
          // Seq 208: the sub-column format (raw replicates, or
          // pre-calculated summaries) is a table setting on grouped, XY
          // and nested tables — the MCP twin of the Groups / Replicates
          // panel's format picker. Values stay in their group's slot;
          // narrowing to a shorter format drops only the slots past its
          // width, exactly as the UI does (the helpers decide that).
          if (type !== "grouped" && type !== "xy" && type !== "nested") {
            throw jobErr(
              job,
              `cannot set a sub-column format — only grouped, xy and nested tables have sub-columns, and this is a ${type} table.`,
            );
          }
          const format = argString(job, job.args, "format") as SummaryFormat;
          if (!SUMMARY_FORMATS.some((f) => f.value === format)) {
            throw jobErr(
              job,
              `has no sub-column format “${format}” — the formats are ${SUMMARY_FORMATS.map((f) => f.value).join(", ")}.`,
            );
          }
          if (summaryFormatOf(data) === format) break; // already that format: no-op success
          label = "Change Sub-column Format";
          next =
            type === "xy"
              ? applySummaryFormatXY(data, format)
              : type === "nested"
                ? applySummaryFormatNested(data, format)
                : applySummaryFormat(data, format);
          break;
        }
        case "set-x-format": {
          // Seq 332: what an XY table's X column holds (numbers, dates or
          // elapsed times) and how dates/elapsed times convert to numbers —
          // the MCP twin of the X Format panel. The cells keep their typed
          // text; the conversion is what the analyses and graphs see.
          if (type !== "xy") {
            throw jobErr(
              job,
              `cannot set an X format — only XY tables have an X column, and this is a ${type} table.`,
            );
          }
          const format = argString(job, job.args, "x_format") as XColumnFormat;
          if (!isXColumnFormat(format)) {
            throw jobErr(
              job,
              `has no X format “${format}” — the formats are numbers, date or elapsed.`,
            );
          }
          const units = argOptString(job, job.args, "x_units");
          if (units !== undefined && !isDateUnit(units)) {
            throw jobErr(
              job,
              `has no X unit “${units}” — the units are seconds, minutes, hours, days, weeks or years.`,
            );
          }
          const startDate = argOptString(job, job.args, "x_start_date");
          if (startDate !== undefined && parseDateCell(startDate) === null) {
            throw jobErr(job, `has no start date “${startDate}” — give a date the X column can read, like 2024-01-16.`);
          }
          const dayFirst = argOptBool(job, job.args, "x_day_first", data.xConversion?.dayFirst ?? false);
          const conversion: XConversion = {
            units: units ?? data.xConversion?.units ?? "days",
            ...(startDate === undefined
              ? data.xConversion?.startDate === undefined
                ? {}
                : { startDate: data.xConversion.startDate }
              : { startDate }),
            ...(dayFirst ? { dayFirst } : {}),
          };
          const nextData = changeXFormat(data, format, conversion);
          if (nextData === data) break; // already that format and conversion: no-op success
          label = "Change X Format";
          next = nextData;
          break;
        }
        case "add-calculated-variable":
        case "set-calculated-variable":
        case "remove-calculated-variable": {
          // Calculated Variables (Prism 11, seq 156): Multiple Variables
          // tables only — the formula core lives in lib/calcvars.ts.
          if (type !== "multiple") {
            throw jobErr(job, `cannot use ${op} — calculated variables only exist in Multiple Variables tables, and this is a ${type} table.`);
          }
          const name = argString(job, job.args, "name");
          if (op === "remove-calculated-variable") {
            if (!isCalculatedColumn(data, name)) {
              throw jobErr(job, `has no calculated variable named “${name}” — ask titer_list_tables for the table's variables first.`);
            }
            label = "Remove Calculated Variable";
            next = removeCalculatedVariable(data, name);
            break;
          }
          const formula = argString(job, job.args, "formula");
          const bare = formula.startsWith("=") ? formula.slice(1) : formula;
          const res =
            op === "add-calculated-variable"
              ? addCalculatedVariable(data, name, bare)
              : setCalculatedFormula(data, name, bare);
          if ("error" in res) throw jobErr(job, res.error);
          label = op === "add-calculated-variable" ? "Add Calculated Variable" : "Edit Calculated Variable";
          next = res.data;
          break;
        }
        case "set-variable-type": {
          // Seq 331: a Multiple Variables column's type, set by hand
          // (manual) — the MCP twin of the Variable Types panel's picker.
          // Auto-detect never overwrites a manual type afterwards.
          if (type !== "multiple") {
            throw jobErr(
              job,
              `cannot set a variable type — only Multiple Variables tables have variable types, and this is a ${type} table.`,
            );
          }
          const column = argInt(job, job.args, "column");
          const variableType = argString(job, job.args, "variable_type");
          if (!isVariableType(variableType)) {
            throw jobErr(
              job,
              `has no variable type “${variableType}” — the types are categorical, continuous and label.`,
            );
          }
          if (column < 1 || column >= data.columns.length) {
            throw jobErr(
              job,
              `has no column ${column} — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`,
            );
          }
          const name = data.columns[column];
          const current = variableTypesOf(data)[name];
          if (current.type === variableType && current.manual) break; // already that way: no-op success
          label = "Set Variable Type";
          next = setVariableType(data, name, variableType);
          break;
        }
        case "set-level-order": {
          // Seq 340: a Multiple Variables column's level order, set by hand
          // — the MCP twin of the Variable Types panel's Level Order
          // section. A later write appends a new level at the end (the
          // store funnel maintains the stored order on every edit).
          if (type !== "multiple") {
            throw jobErr(
              job,
              `cannot set a level order — only Multiple Variables tables have level orders, and this is a ${type} table.`,
            );
          }
          const column = argInt(job, job.args, "column");
          const levelOrder = argStringArray(job, job.args, "level_order");
          if (column < 1 || column >= data.columns.length) {
            throw jobErr(
              job,
              `has no column ${column} — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`,
            );
          }
          const name = data.columns[column];
          if (variableTypesOf(data)[name]?.type !== "categorical") {
            throw jobErr(
              job,
              `column “${name}” is not a categorical variable — only a categorical column has a level order.`,
            );
          }
          if (levelOrder.length === 0) {
            throw jobErr(job, `needs level_order to name at least one level.`);
          }
          const entry = entryLevelKeys(data, name);
          const unknown = levelOrder.find((l) => !entry.includes(l.trim().toLowerCase()));
          if (unknown !== undefined) {
            throw jobErr(
              job,
              `column “${name}” has no level “${unknown}” — ask titer_list_tables for the column's levels first.`,
            );
          }
          const ordered = setLevelOrder(data, name, levelOrder);
          if (ordered === data) break; // already that way: no-op success
          label = "Set Level Order";
          next = ordered;
          break;
        }
        case "set-decimal-places": {
          // Seq 374: a data column's decimal places, set by hand — the MCP
          // twin of the grid's Decimal Places submenu. Display-only: the
          // stored values keep full precision, only the grid rounds what it
          // shows. places is 0–6, or null to clear back to Default (full
          // precision); an out-of-range value errors plainly, never silently
          // clamps (the GUI clamps, MCP errors). Not offered on contingency
          // or survival tables, per decimalsSupported.
          if (!decimalsSupported(type)) {
            throw jobErr(
              job,
              `cannot set decimal places — ${type} tables do not offer decimal places.`,
            );
          }
          const column = argInt(job, job.args, "column");
          if (column < 1 || column >= data.columns.length) {
            throw jobErr(
              job,
              `has no column ${column} — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`,
            );
          }
          const raw = (job.args as Record<string, unknown> | null | undefined)?.places;
          if (raw === undefined) {
            throw jobErr(job, `needs places (0–6, or null to clear to Default).`);
          }
          const places =
            raw === null
              ? undefined
              : typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 6
                ? raw
                : (() => {
                    throw jobErr(job, `needs places to be 0–6, not ${JSON.stringify(raw)}.`);
                  })();
          const name = data.columns[column];
          if (decimalPlacesOf(data, name) === places) break; // already that way: no-op success
          label = places === undefined ? "Decimal Places: Default" : `Decimal Places: ${places}`;
          next = setDecimalPlaces(data, name, places);
          break;
        }
        case "paste-transposed": {
          // Seq 230, the MCP half of Edit ▸ Paste Transposed: `rows` is the
          // clipboard block; it lands transposed (rows become columns) at
          // (at_row, at_col), growing the table as a GUI paste does.
          const raw = (job.args as Record<string, unknown> | null | undefined)?.rows;
          if (
            !Array.isArray(raw) ||
            raw.length === 0 ||
            raw.some(
              (row) =>
                !Array.isArray(row) ||
                row.some((v) => v !== null && typeof v !== "string" && typeof v !== "number"),
            )
          ) {
            throw jobErr(job, "needs rows to be a non-empty array of rows, each an array of strings, numbers or null.");
          }
          const block = (raw as (string | number | null)[][]).map((row) =>
            row.map((v) => (v === null ? null : String(v))),
          );
          const atRow = argInt(job, job.args, "at_row", 0);
          const atCol = argInt(job, job.args, "at_col", 0);
          if (atRow > data.rows.length || atCol >= data.columns.length) {
            throw jobErr(
              job,
              `has no cell (${atRow}, ${atCol}) to paste at — the table holds ${data.rows.length} rows and ${data.columns.length} columns.`,
            );
          }
          label = "Paste Transposed";
          next = writeBlock(data, atRow, atCol, transposeBlock(block), type);
          break;
        }
        case "generate-series": {
          // Create Series (Prism: Insert → Create Series…; seq 169): fill
          // a column with an arithmetic or geometric series. Defaults
          // follow the dialog: the X column on XY/Survival tables, from
          // row 0, for the table's stored rows, starting at 0 in steps of 1.
          const column =
            argOptNumber(job, job.args, "column") ??
            (type === "xy" || type === "survival"
              ? 1
              : (() => {
                  throw jobErr(job, "needs column — only XY and Survival tables default to the X column (1).");
                })());
          if (column < 1) {
            throw jobErr(job, "needs a data column (1 or later) — column 0 holds the row titles, and takes no series.");
          }
          if (column >= data.columns.length) {
            throw jobErr(job, `has no column ${column} — the table has ${data.columns.length} columns (0 is the row titles).`);
          }
          const at = argInt(job, job.args, "at", 0);
          if (at > data.rows.length) {
            throw jobErr(job, `has no row ${at} to start at — the table holds ${data.rows.length} stored rows.`);
          }
          const count = argOptNumber(job, job.args, "count") ?? Math.max(1, data.rows.length - at);
          const spec = {
            count,
            first: argOptNumber(job, job.args, "first") ?? 0,
            mode: ((argOptString(job, job.args, "mode") ?? "arithmetic") as SeriesMode),
            step: argOptNumber(job, job.args, "step") ?? 1,
          };
          const problem = validateSeriesSpec(spec);
          if (problem) throw jobErr(job, problem);
          label = "Create Series";
          next = fillSeries(data, column, at, generateSeries(spec));
          break;
        }
        case "add-data-set": {
          // Data sets (seq 309): the dialog's Add — a new empty set at the end.
          label = "Add Data Set";
          next = addDataSet(data, type);
          break;
        }
        case "reorder-data-set": {
          // Data sets (seq 309): the dialog's Up/Down — move the named set
          // to data-set position `at` (0-based). The graphs' series follow
          // the table order, so no graph edit is needed.
          const name = argString(job, job.args, "name");
          const sets = dataSetsOf(data, type);
          const from = sets.findIndex((s) => s.name === name);
          if (from < 0) {
            throw jobErr(
              job,
              `has no data set “${name}” — the sets are ${sets.map((s) => s.name).join(", ")}.`,
            );
          }
          const to = argInt(job, job.args, "at");
          if (to < 0 || to >= sets.length) {
            throw jobErr(
              job,
              `has no data-set position ${to} — the table has ${sets.length} data sets (0 to ${sets.length - 1}).`,
            );
          }
          if (from === to) break; // already there: no-op success
          label = "Reorder Data Sets";
          next = reorderDataSet(data, type, from, to);
          // TITER-588 follow-up 2: the permutation travels with the edit, so
          // the analyses pinned by column index follow the moved columns
          // (followTable remaps their yColumn) instead of keeping the old slot.
          const order = reorderColumnOrder(data, type, from, to);
          if (order) move = { permuted: order };
          break;
        }
        case "remove-data-set": {
          // Data sets (seq 309): the dialog's Remove. Without `confirm`, an
          // analysis that runs on the set blocks the removal with its name
          // instead of orphaning silently; with `confirm: true` the removal
          // goes through the store's removeDataSet, so the orphaning lands
          // in the same undo step. The last set is refused outright.
          const name = argString(job, job.args, "name");
          const sets = dataSetsOf(data, type);
          const index = sets.findIndex((s) => s.name === name);
          if (index < 0) {
            throw jobErr(
              job,
              `has no data set “${name}” — the sets are ${sets.map((s) => s.name).join(", ")}.`,
            );
          }
          const dependents = dependentAnalyses(state.nodes, tableId, name);
          const confirm = argOptBool(job, job.args, "confirm", false);
          if (dependents.length > 0 && !confirm) {
            throw jobErr(
              job,
              `data set “${name}” can't be removed yet — ${dependents.map((n) => `“${n.name}”`).join(", ")} ${dependents.length > 1 ? "run" : "runs"} on it. Pass confirm: true to remove it and orphan ${dependents.length > 1 ? "those analyses" : "that analysis"} (frozen results, re-pointable).`,
            );
          }
          const removed = removeDataSet(data, type, index);
          if ("error" in removed) throw jobErr(job, removed.error);
          const beforeRevision = state.revision;
          actions.removeDataSet(tableId, removed.data, name, "Remove Data Set");
          await settleAfterDispatch(deps, beforeRevision);
          return {
            result: {
              project_id: job.project_id,
              table_id: tableId,
              rows: removed.data.rows.length,
              data_columns: removed.data.columns.length - 1,
              data_sets: dataSetsOf(removed.data, type).map((s) => s.name),
              orphaned_analyses: dependents.map((n) => n.name),
            },
          };
        }
        default:
          throw jobErr(
            job,
            `has no edit op “${op}” — the ops are insert-rows, delete-rows, insert-columns, delete-columns, rename-column, rename-group, exclude-cells, include-cells, set-cell-background, freeze-title, convert-comma-decimals, add-calculated-variable, set-calculated-variable, remove-calculated-variable, set-variable-type, set-level-order, set-decimal-places, set-summary-format, set-x-format, paste-link, remove-link, generate-series, paste-transposed, add-data-set, reorder-data-set, remove-data-set.`,
          );
      }
      if (next === null) {
        // A vacuous op (already that name, already frozen, nothing to
        // convert): success, no dispatch, no undo step.
        return {
          result: {
            project_id: job.project_id,
            table_id: tableId,
            rows: data.rows.length,
            data_columns: data.columns.length - 1,
            ...(op === "set-summary-format" ? { summary_format: summaryFormatOf(data) } : {}),
            ...(op === "add-data-set" || op === "reorder-data-set"
              ? { data_sets: dataSetsOf(data, type).map((s) => s.name) }
              : {}),
            ...(op === "set-x-format"
              ? { x_format: xFormatOf(data), x_conversion: data.xConversion ?? null }
              : {}),
          },
        };
      }
      actions.updateTable(tableId, next, label, move);
      // Same read-back shape as create-table (v1.6 race fix): the commit
      // must land before the next job reads the table, or a following
      // edit-table op sees pre-edit state and can silently no-op (a
      // set-summary-format back to Replicates reads "replicates" and
      // reports success while the Mean/SD/N columns stay).
      await settleAfterDispatch(deps, beforeRevision);
      return {
        result: {
          project_id: job.project_id,
          table_id: tableId,
          rows: next.rows.length,
          data_columns: next.columns.length - 1,
          ...(op === "set-summary-format" ? { summary_format: next.summaryFormat ?? "replicates" } : {}),
          ...(op === "add-data-set" || op === "reorder-data-set"
            ? { data_sets: dataSetsOf(next, type).map((s) => s.name) }
            : {}),
          ...(op === "set-x-format" ? { x_format: xFormatOf(next), x_conversion: next.xConversion ?? null } : {}),
        },
      };
    }
    case "refresh-linked-data": {
      // Linked paste (Prism 11, seq 168): re-read a table's linked source
      // file into its region. An unchanged source is a no-op success — no
      // dispatch, no undo step, no dirty flag — so a refresh that finds
      // nothing new costs nothing.
      const actions = tableActions(job, deps);
      const tableId = argString(job, job.args, "table_id");
      const state = deps.getState();
      const node = tableNode(job, state, tableId);
      const type = node.tableType ?? "column";
      const data = node.data ?? { columns: ["Title"], rows: [] };
      const link = data.linkedPaste;
      if (!link) {
        throw jobErr(job, "has no linked data — paste a file as a link first (paste-link).");
      }
      const content = await readLinkedSource(job, deps, link.sourcePath, link.kind);
      let res: { data: TableData; changed: boolean; droppedColumns: number };
      try {
        res = await refreshLinked(data, link, content, type);
      } catch (err) {
        throw jobErr(job, err instanceof Error ? err.message : "couldn't be read as data.");
      }
      if (!res.changed) {
        return {
          result: {
            project_id: job.project_id,
            table_id: tableId,
            rows: data.rows.length,
            data_columns: data.columns.length - 1,
            updated: false,
            dropped_columns: 0,
          },
        };
      }
      // Same read-back shape as edit-table (v1.6 race fix): the commit
      // must land before the next job reads the table, or a following
      // refresh reads pre-refresh state and reports a change that already
      // happened. `deps.flush` alone does not settle a lagging getState.
      const beforeRevision = state.revision;
      actions.updateTable(tableId, res.data, "Update Linked Data");
      await settleAfterDispatch(deps, beforeRevision);
      return {
        result: {
          project_id: job.project_id,
          table_id: tableId,
          rows: res.data.rows.length,
          data_columns: res.data.columns.length - 1,
          updated: true,
          dropped_columns: res.droppedColumns,
        },
      };
    }
    case "duplicate-family": {
      const actions = tableActions(job, deps);
      const tableId = argString(job, job.args, "table_id");
      const state = deps.getState();
      tableNode(job, state, tableId);
      const before = new Set(state.rootOrder);
      const beforeRevision = state.revision;
      actions.duplicateFamily(tableId);
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      const createdId =
        after.activeNodeId && !before.has(after.activeNodeId) && after.nodes[after.activeNodeId]?.type === "table"
          ? after.activeNodeId
          : after.rootOrder.find((id) => !before.has(id) && after.nodes[id]?.type === "table");
      if (!createdId) {
        throw jobErr(job, "duplicated the table but its id could not be read back — ask titer_list_tables for the new table.");
      }
      const children = (after.childOrder?.[createdId] ?? [])
        .map((id) => after.nodes[id])
        .filter((n): n is ProjectNode => n !== undefined);
      return {
        result: {
          project_id: job.project_id,
          table_id: createdId,
          children: {
            analyses: children.filter((n) => n.type === "analysis").map((n) => n.id),
            graphs: children.filter((n) => n.type === "graph").map((n) => n.id),
          },
        },
        created: { table_id: createdId },
      };
    }
    case "convert-to-nested": {
      const actions = tableActions(job, deps);
      const tableId = argString(job, job.args, "table_id");
      const subgroups = argInt(job, job.args, "subgroups");
      const replicates = argInt(job, job.args, "replicates_per_subgroup");
      const labels = argOptStringArray(job, job.args, "subgroup_labels");
      const node = tableNode(job, deps.getState(), tableId);
      if (node.frozen) {
        throw jobErr(job, `Table “${node.name}” is frozen — unfreeze it before converting it.`);
      }
      if (node.tableType !== "column") {
        throw jobErr(
          job,
          `only a Column table converts to Nested — “${node.name}” is a ${TABLES[node.tableType!].label} table.`,
        );
      }
      const beforeRevision = deps.getState().revision;
      try {
        actions.convertTableToNested(tableId, {
          subgroups,
          replicates,
          ...(labels !== undefined ? { subgroupLabels: labels } : {}),
        });
      } catch (err) {
        // The store action's plain-language refusal (rows that don't tile,
        // a bad label) — the job reports it, not a bare throw.
        throw jobErr(job, err instanceof Error ? err.message : String(err));
      }
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState().nodes[tableId]!;
      const data = after.data!;
      return {
        result: {
          project_id: job.project_id,
          table_id: tableId,
          name: after.name,
          table_type: TABLES["nested"].label,
          groups: data.groups ?? 0,
          subgroups: data.subgroups ?? 0,
          replicates: data.replicates ?? 0,
          rows: data.rows.length,
          data_columns: (data.columns.length ?? 1) - 1,
        },
      };
    }
    case "convert-nested-import": {
      const actions = tableActions(job, deps);
      const tableId = argString(job, job.args, "table_id");
      const node = tableNode(job, deps.getState(), tableId);
      if (node.frozen) {
        throw jobErr(job, `Table “${node.name}” is frozen — unfreeze it before converting it.`);
      }
      if (node.tableType !== "column") {
        throw jobErr(
          job,
          `only a Column table converts to Nested — “${node.name}” is a ${TABLES[node.tableType!].label} table.`,
        );
      }
      const beforeRevision = deps.getState().revision;
      try {
        actions.convertNestedImportToNested(tableId);
      } catch (err) {
        // The store action's plain-language refusal (not an imported
        // nested shape) — the job reports it, not a bare throw.
        throw jobErr(job, err instanceof Error ? err.message : String(err));
      }
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState().nodes[tableId]!;
      const data = after.data!;
      return {
        result: {
          project_id: job.project_id,
          table_id: tableId,
          name: after.name,
          table_type: TABLES["nested"].label,
          groups: data.groups ?? 0,
          subgroups: data.subgroups ?? 0,
          replicates: data.replicates ?? 0,
          rows: data.rows.length,
          data_columns: (data.columns.length ?? 1) - 1,
        },
      };
    }
    case "rename-node": {
      const actions = tableActions(job, deps);
      const nodeId = argString(job, job.args, "node_id");
      const name = argString(job, job.args, "name");
      const node = anyNode(job, deps.getState(), nodeId);
      if (!name.trim()) throw jobErr(job, "needs a non-empty name.");
      if (node.name !== name) {
        actions.renameNode(nodeId, name);
        await deps.flush?.();
      }
      return { result: { project_id: job.project_id, node_id: nodeId, name } };
    }
    case "delete-node": {
      const actions = tableActions(job, deps);
      const nodeId = argString(job, job.args, "node_id");
      const state = deps.getState();
      const node = anyNode(job, state, nodeId);
      if (node.type === "table") {
        const tables = state.rootOrder.filter((id) => state.nodes[id]?.type === "table");
        if (tables.length <= 1) {
          throw jobErr(
            job,
            `cannot delete table “${node.name}” — it is the last table in the project, and a project always has at least one table.`,
          );
        }
      }
      actions.removeNode(nodeId);
      await deps.flush?.();
      return { result: { project_id: job.project_id, node_id: nodeId, deleted: true } };
    }
    case "reorder-nodes": {
      const actions = tableActions(job, deps);
      const order = argStringArray(job, job.args, "order");
      const parentId = argOptString(job, job.args, "parent_id");
      const state = deps.getState();
      if (parentId === undefined) {
        checkExactOrder(job, order, state.rootOrder, "the project's root items");
        if (!ordersEqual(order, state.rootOrder)) {
          actions.reorderTables(order);
          await deps.flush?.();
        }
      } else {
        const parent = anyNode(job, state, parentId);
        if (parent.type !== "table") {
          throw jobErr(job, `cannot reorder the children of “${parentId}” — only a table has children to reorder (it is a ${parent.type}).`);
        }
        const current = state.childOrder?.[parentId] ?? [];
        checkExactOrder(job, order, current, `the children of table “${parent.name}”`);
        if (!ordersEqual(order, current)) {
          actions.reorderChildren(parentId, order);
          await deps.flush?.();
        }
      }
      return { result: { project_id: job.project_id, order } };
    }
    case "undo": {
      const actions = tableActions(job, deps);
      const state = deps.getState();
      const undone = state.past?.at(-1)?.label ?? null;
      if (undone === null) {
        return { result: { project_id: job.project_id, undone: null, can_redo: (state.future?.length ?? 0) > 0 } };
      }
      const beforeRevision = state.revision;
      actions.undo();
      // The response reads post-undo state (`future`): wait on the
      // revision, or a deferred commit reads can_redo false (v1.6 F6).
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      return { result: { project_id: job.project_id, undone, can_redo: (after.future?.length ?? 0) > 0 } };
    }
    case "redo": {
      const actions = tableActions(job, deps);
      const state = deps.getState();
      const redone = state.future?.at(-1)?.label ?? null;
      if (redone === null) {
        return { result: { project_id: job.project_id, redone: null, can_undo: (state.past?.length ?? 0) > 0 } };
      }
      const beforeRevision = state.revision;
      actions.redo();
      // Same read-back shape as undo (v1.6 F6).
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      return { result: { project_id: job.project_id, redone, can_undo: (after.past?.length ?? 0) > 0 } };
    }
    // L6 — graph / figure / info-sheet tools (src/store/mcp-graphs.ts):
    // the branches validate against live state and throw plain-language
    // errors the awaiting tool returns as tool errors. Action names are
    // kebab-case, one per tool; see the lane log for the table.
    case "build-graph":
      return executeBuildGraph(job, toGraphDeps(deps));
    case "list-regenerable-graphs":
      return executeListRegenerableGraphs(job, toGraphDeps(deps));
    case "regenerate-graphs":
      return executeRegenerateGraphs(job, toGraphDeps(deps));
    case "update-graph":
      return executeUpdateGraph(job, toGraphDeps(deps));
    case "clone-graph":
      return executeCloneGraph(job, toGraphDeps(deps));
    case "unify-graphs":
      return executeUnifyGraphs(job, toGraphDeps(deps));
    case "freeze-graph":
      return executeFreezeGraph(job, toGraphDeps(deps));
    case "freeze-figure":
      return executeFreezeFigure(job, toGraphDeps(deps));
    case "add-drawing-object":
      return executeAddDrawingObject(job, toGraphDeps(deps));
    case "update-drawing-object":
      return executeUpdateDrawingObject(job, toGraphDeps(deps));
    case "delete-drawing-object":
      return executeDeleteDrawingObject(job, toGraphDeps(deps));
    case "arrange-drawing-objects":
      return executeArrangeDrawingObjects(job, toGraphDeps(deps));
    case "create-figure":
      return executeCreateFigure(job, toGraphDeps(deps));
    case "update-figure":
      return executeUpdateFigure(job, toGraphDeps(deps));
    case "list-layouts":
      return executeListLayouts(job, toGraphDeps(deps));
    case "save-layout":
      return executeSaveLayout(job, toGraphDeps(deps));
    case "apply-layout":
      return executeApplyLayout(job, toGraphDeps(deps));
    case "rename-layout":
      return executeRenameLayout(job, toGraphDeps(deps));
    case "update-layout":
      return executeUpdateLayout(job, toGraphDeps(deps));
    case "delete-layout":
      return executeDeleteLayout(job, toGraphDeps(deps));
    case "list-tabs":
      return executeListTabs(job, toTabsDeps(deps));
    case "open-tab":
      return executeOpenTab(job, toTabsDeps(deps));
    case "close-tab":
      return executeCloseTab(job, toTabsDeps(deps));
    case "activate-tab":
      return executeActivateTab(job, toTabsDeps(deps));
    case "create-info-sheet":
      return executeCreateInfoSheet(job, toGraphDeps(deps));
    case "update-info-sheet":
      return executeUpdateInfoSheet(job, toGraphDeps(deps));
    case "simulate-data": {
      // L5: draw a new table of simulated values (Analysis ▸ Simulate
      // data…) — one webR round-trip, so the tool awaits this job like the
      // table tools. The spec is validated by the same function the dialog
      // uses, so the rules cannot drift from the app.
      const actions = tableActions(job, deps);
      const type = argString(job, job.args, "table_type");
      if (type !== "column" && type !== "grouped" && type !== "xy") {
        throw jobErr(job, `has no simulated table type “${type}” — simulate builds column, grouped or xy tables.`);
      }
      const simType = type as "column" | "grouped" | "xy";
      const distribution = argString(job, job.args, "distribution");
      if (!(SIMULATION_DISTRIBUTIONS as string[]).includes(distribution)) {
        throw jobErr(
          job,
          `has no distribution “${distribution}” — the distributions are ${SIMULATION_DISTRIBUTIONS.join(", ")}.`,
        );
      }
      const spec: SimulationSpec = {
        distribution: distribution as SimulationDistribution,
        mean: argOptNumber(job, job.args, "mean"),
        sd: argOptNumber(job, job.args, "sd"),
        meanlog: argOptNumber(job, job.args, "meanlog"),
        sdlog: argOptNumber(job, job.args, "sdlog"),
        min: argOptNumber(job, job.args, "min"),
        max: argOptNumber(job, job.args, "max"),
        size: argOptNumber(job, job.args, "size"),
        prob: argOptNumber(job, job.args, "prob"),
        lambda: argOptNumber(job, job.args, "lambda"),
        rate: argOptNumber(job, job.args, "rate"),
        n: argInt(job, job.args, "n"),
        datasets: argInt(job, job.args, "datasets"),
        seed: argInt(job, job.args, "seed"),
        tableType: simType,
      };
      const problem = validateSimulationSpec(spec);
      if (problem) throw jobErr(job, problem);
      const preState = deps.getState();
      const before = new Set(preState.rootOrder);
      const beforeRevision = preState.revision;
      const data = await simulateTableData(spec);
      actions.createSimulatedTable(simType, data);
      // Same read-back shape as create-table (v1.6 F3).
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      const createdId = after.rootOrder.find((id) => !before.has(id) && after.nodes[id]?.type === "table");
      if (!createdId) {
        throw jobErr(job, "simulated the data but its table's id could not be read back — ask titer_list_tables for the new table.");
      }
      const created = after.nodes[createdId]!;
      return {
        result: {
          project_id: job.project_id,
          table_id: createdId,
          name: created.name,
          table_type: TABLES[simType].label,
          rows: created.data?.rows.length ?? 0,
          data_columns: (created.data?.columns.length ?? 1) - 1,
        },
        created: { table_id: createdId },
      };
    }
    case "apply-method": {
      // L5: apply a `.pzm` method file's analyses + graphs to a table —
      // the same path as Analysis ▸ Apply Method… (use-document.ts),
      // minus the native alerts. The created analyses are nodes with
      // params, not runs (as in the UI — they compute when viewed).
      const actions = tableActions(job, deps);
      const tableId = argString(job, job.args, "table_id");
      const text = argString(job, job.args, "text");
      const state = deps.getState();
      const table = tableNode(job, state, tableId);
      const tableType = table.tableType;
      if (tableType === undefined) {
        throw jobErr(job, `cannot apply a method to table “${table.name}” — it has no table type recorded.`);
      }
      // Seq 702: a Prism-native .pzm is explained by content (the Rust
      // reader already refuses a Prism container by name; this covers
      // any other non-Titer content that reaches the dispatcher).
      const foreign = foreignTemplateMessage("method.pzm", text);
      if (foreign) throw jobErr(job, foreign);
      let parsed: ReturnType<typeof parseProjectText>;
      try {
        parsed = parseProjectText(text);
      } catch {
        throw jobErr(job, "could not be read as a method file — it is not a Titer project file.");
      }
      if ("error" in parsed) throw jobErr(job, `could not be read as a method file — ${parsed.error}`);
      const method = extractMethod(parsed.project);
      if (!method || (method.analyses.length === 0 && method.graphs.length === 0)) {
        throw jobErr(job, "has no analyses or graphs to apply.");
      }
      const kept = methodForTable(method, tableType, table.data);
      if (kept.analyses.length === 0 && kept.graphs.length === 0) {
        // Nothing fits this table: a successful no-op, with the reasons.
        return {
          result: {
            project_id: job.project_id,
            table_id: tableId,
            created: { analyses: [], graphs: [] },
            skipped: kept.skipped,
          },
        };
      }
      const create =
        deps.createAnalysis ??
        (() => {
          throw new Error("This window can't create analyses (no createAnalysis).");
        });
      const idMap: Record<string, string> = {};
      const appliedAnalyses: string[] = [];
      for (const a of kept.analyses) {
        idMap[a.id] = create(tableId, a.analysisType, a.analysisParams);
        appliedAnalyses.push(idMap[a.id]);
      }
      const appliedGraphs: string[] = [];
      const droppedLinks: string[] = [];
      for (const g of kept.graphs) {
        const { options, dropped } = remapGraphOptions(g.graphOptions, idMap);
        appliedGraphs.push(actions.createGraph(tableId, g.graphType, options));
        for (const key of dropped) {
          droppedLinks.push(`${g.name} — dropped its link to an analysis that wasn't applied (${key}).`);
        }
      }
      return {
        result: {
          project_id: job.project_id,
          table_id: tableId,
          created: { analyses: appliedAnalyses, graphs: appliedGraphs },
          skipped: kept.skipped,
          dropped_links: droppedLinks,
        },
        created: { table_id: tableId },
      };
    }
    case "apply-template": {
      // L2: start from a built-in template (seq 167) — the same plan the
      // Welcome dialog applies in the UI (`planTemplateApply`): a fresh
      // window's untouched table is replaced, anywhere else the template
      // adds a table. The graphs are nodes with defaults, not runs (as in
      // the UI — they draw when viewed).
      const actions = tableActions(job, deps);
      const templateId = argString(job, job.args, "template_id");
      const template = templateById(templateId);
      if (!template) {
        throw jobErr(
          job,
          `has no template “${templateId}” — the templates are ${TEMPLATES.map((t) => t.id).join(", ")}.`,
        );
      }
      const preState = deps.getState();
      const before = new Set(preState.rootOrder);
      const beforeRevision = preState.revision;
      const plan = planTemplateApply(template, {
        nodes: preState.nodes,
        rootOrder: preState.rootOrder,
        childOrder: preState.childOrder,
      });
      if (plan.replaceTableId) actions.removeNode(plan.replaceTableId);
      actions.createTableWithData(plan.table.tableType, plan.table.data, plan.table.name);
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      const createdId =
        after.activeNodeId && !before.has(after.activeNodeId) && after.nodes[after.activeNodeId]?.type === "table"
          ? after.activeNodeId
          : after.rootOrder.find((id) => !before.has(id) && after.nodes[id]?.type === "table");
      if (!createdId) {
        throw jobErr(job, "applied the template but its table's id could not be read back — ask titer_list_tables for the new table.");
      }
      const created = after.nodes[createdId]!;
      const graphIds: string[] = [];
      for (const g of plan.graphs) graphIds.push(actions.createGraph(createdId, g.graphType, g.options));
      return {
        result: {
          project_id: job.project_id,
          template_id: template.id,
          template_name: template.name,
          table_id: createdId,
          name: created.name,
          table_type: TABLES[plan.table.tableType].label,
          rows: created.data?.rows.length ?? 0,
          data_columns: (created.data?.columns.length ?? 1) - 1,
          graphs: graphIds,
          replaced_pristine_table: plan.replaceTableId !== null,
        },
        created: { table_id: createdId },
      };
    }
    case "apply-wand": {
      // L5: analyze + graph this table like another table (Analysis ▸ Use
      // Wand…) — the store's `applyWand`, one target, one undo step. The
      // report is the existing `WandReport`; the created ids are diffed
      // from the table's children before/after.
      const tableId = argString(job, job.args, "table_id");
      const exampleId = argString(job, job.args, "example_table_id");
      const prefix = argOptString(job, job.args, "prefix") ?? "";
      const state = deps.getState();
      tableNode(job, state, tableId);
      tableNode(job, state, exampleId);
      const before = new Set(state.childOrder?.[tableId] ?? []);
      const beforeRevision = state.revision;
      const apply =
        deps.applyWand ??
        (() => {
          throw new Error("This window can't use the Wand (no applyWand).");
        });
      const report = apply(exampleId, [tableId], prefix);
      // The created ids are diffed from post-dispatch state (same
      // read-back shape as create-table).
      await settleAfterDispatch(deps, beforeRevision);
      const after = deps.getState();
      const created = (after.childOrder?.[tableId] ?? [])
        .filter((id) => !before.has(id))
        .map((id) => after.nodes[id])
        .filter((n): n is ProjectNode => n !== undefined);
      return {
        result: {
          project_id: job.project_id,
          table_id: tableId,
          created: {
            analyses: created.filter((n) => n.type === "analysis").map((n) => n.id),
            graphs: created.filter((n) => n.type === "graph").map((n) => n.id),
          },
          report,
        },
        created: { table_id: tableId },
      };
    }
    case "run-script": {
      // L5: run a Prism script against the whole project (File ▸ Run
      // Script…) — the pure engine (`lib/prism-script.ts`), one undo step
      // ("Run Script"). A run that hits an error changes nothing, so the
      // job errors with the log. The script's effects (file writes, graph
      // exports, save, print) are REPORTED, not executed: graph exports
      // need the headless render path (GAP-2, L8), and executing file
      // writes from an agent script is the coordinator's call, not this
      // lane's. `Import` names files the engine cannot read here, so it
      // errors plainly instead of silently skipping.
      const script = argString(job, job.args, "script");
      const state = deps.getState();
      const doc = {
        nodes: state.nodes,
        rootOrder: state.rootOrder,
        childOrder: state.childOrder,
        activeNodeId: state.activeNodeId,
        projectName: state.projectName,
      };
      const result = runScript(doc, script, {});
      if (result.stopped) {
        throw jobErr(job, `stopped without changing anything — ${result.log.join(" ")}`);
      }
      const changed = JSON.stringify(result.doc) !== JSON.stringify(doc);
      if (changed) {
        const apply =
          deps.applyScript ??
          (() => {
            throw new Error("This window can't run scripts (no applyScript).");
          });
        apply(result.doc);
        await deps.flush?.();
      }
      return {
        result: {
          project_id: job.project_id,
          replaced: changed,
          log: result.log,
          effects: result.effects,
          effects_executed: false,
          effects_note:
            "The script's file writes, graph exports, save and print effects were reported, not executed — graph exports need the headless render path (L8), and file writes from an agent script are not wired in this lane.",
        },
      };
    }
    // L8 — export tools (src/store/mcp-export.ts): the branches render
    // offscreen and write the file; the path is resolved by Rust.
    case "export-graph":
      return executeExportGraph(job, toExportDeps(deps));
    case "export-figure":
      return executeExportFigure(job, toExportDeps(deps));
    case "export-all-graphs":
      return executeExportAllGraphs(job, toExportDeps(deps));
    case "export-office":
      return executeExportOffice(job, toExportDeps(deps));
    case "export-table-data":
      return executeExportTableData(job, toExportDeps(deps));
    case "copy-graph-image":
      return executeCopyGraphImage(job, toExportDeps(deps));
    case "copy-table":
      return executeCopyTable(job, toExportDeps(deps));
    case "sample-size-power": {
      // Seq 207: the sample-size/power calculator is pure math — no table,
      // no project content — so the job needs no store deps at all: it
      // validates the args (the frontend validator is the authority, as
      // with simulate-data) and runs the same engine the dialog uses, so
      // the MCP tool returns the identical numbers as the UI.
      const args = (job.args ?? {}) as Record<string, unknown>;
      const params = validateSampleSizeParams({
        test: args.test,
        solveFor: args.solve_for ?? args.solveFor,
        alpha: args.alpha,
        alternative: args.alternative,
        effect: args.effect,
        n: args.n,
        power: args.power,
        groups: args.groups,
        chiSquareDf: args.chi_square_df ?? args.chiSquareDf,
        categories: args.categories,
        sdRatio: args.sd_ratio ?? args.sdRatio,
        p0: args.p0,
        p1: args.p1,
      });
      const r = solveSampleSizePower(params);
      return {
        result: {
          test: r.test,
          solve_for: r.solveFor,
          alpha: r.alpha,
          alternative: r.alternative,
          effect: r.effect,
          n: r.n,
          n_rounded: r.nRounded,
          power: r.power,
          power_at_rounded_n: r.powerAtRoundedN,
          n_label: r.nLabel,
          effect_label: r.effectLabel,
          groups: r.groups,
          chi_square_df: r.chiSquareDf,
          sd_ratio: r.sdRatio,
          df: r.df,
          curve: r.curve,
          solved_n: r.solvedN,
          solved_power: r.solvedPower,
          plain_language: r.plainLanguage,
        },
      };
    }
    default:
      throw new Error(`Unknown job action “${job.action}”.`);
  }
}

/** The dispatcher: claims this window's jobs and runs them, one at a time.
 *  Mounted once, in AppShell, next to `useMcpSnapshotPublisher` (same
 *  pattern, same place). A no-op where there is no native shell (web
 *  preview, tests). */
export function useMcpJobDispatcher() {
  const store = useProjectStore();
  const actions = useProjectActions();
  // Captured once: both read the latest state through refs (`get` reads
  // `latest.current`; the actions are memoised once in the provider), so
  // the effect below mounts once and never goes stale.
  const getState = store.get;
  const cacheAnalysisResult = actions.cacheAnalysisResult;
  const clearCachedAnalysisResult = actions.clearCachedAnalysisResult;
  const createAnalysis = actions.createAnalysis;
  const createFlowSample = actions.createFlowSample;
  const updateFlowSampleCompensation = actions.updateFlowSampleCompensation;
  const createFlowStatsTable = actions.createFlowStatsTable;
  const updateFlowSampleTransforms = actions.updateFlowSampleTransforms;
  const updateFlowSampleGating = actions.updateFlowSampleGating;
  const createPluginAnalysis = actions.createPluginAnalysis;
  const renameNode = actions.renameNode;
  const setAnalysisFrozen = actions.setAnalysisFrozen;
  const setResultCellBackground = actions.setResultCellBackground;
  const setTableFrozen = actions.setTableFrozen;
  const setAnalysisParams = actions.setAnalysisParams;
  const applyWand = actions.applyWand;
  const applyScript = actions.applyScript;
  const loadProject = actions.loadProject;
  const markSaved = actions.markProjectSaved;
  // The table branches dispatch through these actions; after a dispatch
  // they need the store to have settled before reading the new state
  // back (a created table's id, an undo label) — two macrotasks, by which
  // time React has flushed the render and the layout effects that keep
  // `latest` current.
  const flush = () => new Promise<void>((resolve) => setTimeout(() => setTimeout(resolve, 0), 0));
  // The two read-back branches wait on the store's monotonic `revision`
  // instead of two blind macrotasks (v1.6 race fix): under load React can
  // defer the commit past two zero-timers, so the id read-back saw
  // pre-dispatch state. The flush first gives the common case its usual
  // settle; the revision wait then covers the deferred commit, bounded
  // (2 s) — a timeout falls through to the read-back, which errors
  // plainly if the id still isn't there. The drain's post-job publish
  // below uses the same wait (1 s bound): a publish read from a
  // pre-commit `getState()` hands Rust a stale snapshot, and the very
  // next tool call — an immediate read, or a default-path export that
  // needs the save's filePath — sees pre-job state (L10 run 2: the
  // update_info_sheet constants read back stale, and the default-path
  // export fell through to `document_dir()` and died on tauri
  // `UnknownPath`). A job that never moves the revision (a read-only
  // export, a no-op) pays at most the bound, then publishes as-is.
  const flushUntilRevision = async (before: number, timeoutMs = 2000) => {
    await flush();
    await waitForRevision(() => getState().revision, before, timeoutMs);
  };
  // Jobs already handed to an execution: the frontend side of the
  // once-only discipline (Rust's `take_jobs` is the other half — a job
  // claimed there is never handed out again, and a job seen here is never
  // executed again).
  const seenRef = React.useRef(new Set<string>());
  // The job executing now, if any — the cancel event's target.
  const runningRef = React.useRef<{ jobId: string; action: string } | null>(null);
  // Jobs Rust cancelled after this window claimed them (2.0.20 E2E
  // follow-up, state_q16_cancel_job): `take_jobs` claims a whole batch
  // and marks every job Running up front, so a job claimed-but-not-yet-
  // executing is already Running when its cancel lands — Rust sets it
  // Cancelled and emits `mcp-cancel-job`, and the drain must not execute
  // it when its turn comes. Job ids are unique, so the set never needs
  // pruning within one window's lifetime.
  const cancelledRef = React.useRef(new Set<string>());
  // The analysis each claimed `run-analysis` job runs, by job id — the
  // cancel handler's purge key: the `mcp-cancel-job` event carries only
  // the job id, and the drain is the one place that sees the job's args.
  // Job ids are unique, so the map never needs pruning within one
  // window's lifetime (same discipline as `cancelledRef` above).
  const jobAnalysisRef = React.useRef(new Map<string, string>());

  React.useEffect(() => {
    if (!isNative) return;
    let stopped = false;
    let busy = false;
    let pending = false;

    /** Claim every queued job and run it, in order, one at a time. */
    const drain = async () => {
      if (busy) {
        pending = true;
        return;
      }
      busy = true;
      try {
        while (!stopped) {
          pending = false;
          let jobs: McpJob[];
          try {
            jobs = await mcpTakeJobs();
          } catch {
            return;
          }
          for (const job of jobs) {
            if (stopped) return;
            if (seenRef.current.has(job.job_id)) continue;
            // Record the run's analysis before anything can skip it, so
            // a cancel that lands mid-run — or on a claimed job the drain
            // is about to skip — can still purge it (the event carries
            // only the job id — see `jobAnalysisRef` above).
            if (job.action === "run-analysis") {
              const analysisId = (job.args as { analysis_id?: unknown } | null | undefined)?.analysis_id;
              if (typeof analysisId === "string" && analysisId) jobAnalysisRef.current.set(job.job_id, analysisId);
            }
            // A claimed job cancelled while an earlier job in the batch
            // was executing never runs: its cancel event arrived when
            // `runningRef` still pointed at the earlier job, so the
            // handler below could not stop it via `cancel_r` — this skip
            // is what keeps its analysis uncomputed (Rust already holds
            // it Cancelled, so no completion is reported for it).
            if (cancelledRef.current.has(job.job_id)) continue;
            seenRef.current.add(job.job_id);
            runningRef.current = { jobId: job.job_id, action: job.action };
            // The revision before the job runs: the post-job publish waits
            // for it to move, so the snapshot Rust gets is post-job even
            // when React defers the commit past the flush (see above).
            const revBefore = getState().revision;
            try {
              const { result, created } = await executeJob(job, {
                getState,
                cacheAnalysisResult,
                isJobCancelled: (jobId) => cancelledRef.current.has(jobId),
                createAnalysis,
                createFlowSample,
                updateFlowSampleCompensation,
                createFlowStatsTable,
                updateFlowSampleTransforms,
                updateFlowSampleGating,
                createPluginAnalysis,
                renameNode,
                setAnalysisFrozen,
                setResultCellBackground,
                setTableFrozen,
                setAnalysisParams,
                applyWand,
                applyScript,
                loadProject,
                markSaved,
                actions,
                flush,
                flushUntilRevision,
              });
              // Publish the post-job project immediately — before
              // `mcpCompleteJob` wakes Rust — so the next tool call reads
              // post-job state instead of the snapshot still waiting out
              // the 500 ms debounce (v1.6 race fix). The revision wait
              // first lets a deferred commit land; without it the publish
              // can carry pre-job state (L10 run 2).
              await flushUntilRevision(revBefore, 1000);
              await publishMcpSnapshotNow(getState());
              // A completion report is always sent; Rust ignores it for a
              // job that is already terminal (a cancel that landed first).
              await mcpCompleteJob(job.job_id, "done", result, undefined, created).catch((err) => {
                console.warn("[titer/mcp-dispatch] mcpCompleteJob failed:", job.job_id, err);
              });
            } catch (err: unknown) {
              const message = err instanceof Error ? err.message : String(err);
              await flushUntilRevision(revBefore, 1000);
              await publishMcpSnapshotNow(getState());
              await mcpCompleteJob(job.job_id, "error", undefined, message, undefined).catch((reportErr) => {
                console.warn("[titer/mcp-dispatch] mcpCompleteJob failed:", job.job_id, reportErr);
              });
            } finally {
              if (runningRef.current?.jobId === job.job_id) runningRef.current = null;
            }
          }
          if (!pending) return;
        }
      } finally {
        busy = false;
      }
    };

    void drain(); // Jobs queued before this window mounted.
    let offRun: (() => void) | undefined;
    let offCancel: (() => void) | undefined;
    void onMcpRunJob(() => void drain()).then((off) => {
      offRun = off;
    });
    // A running job's cancel maps to the `cancel_r` path: only this job's
    // R work is live (serial dispatch), so dropping this window's waiting
    // requests drops that job's work and nothing else. The run's rejection
    // is reported as an error, which Rust discards — the job is already
    // `cancelled` there. Every cancelled id is also recorded, not just
    // the running one's: a claimed-but-not-yet-executing job's cancel
    // arrives while `runningRef` points at an earlier job in the batch,
    // and without the record the drain would execute it when its turn
    // comes and publish a computed result for a cancelled job (the
    // state_q16_cancel_job flake — cancel reported "cancelled" yet the
    // queued analysis still computed).
    void onMcpCancelJob((jobId) => {
      cancelledRef.current.add(jobId);
      // Retroactive purge (state_q16_cancel_job): the run may already
      // have published its outcome — publish precedes the completion
      // report, so a cancel that lands after the run still leaves a
      // computed result on the node as `cachedResult`, which
      // `titer_read_results` falls back to once Rust drops the session
      // entry. Clear it and re-publish, so the next read is
      // `not_computed` (the revision wait first, as the drain does —
      // React may defer the commit past the dispatch). A run still in
      // flight re-checks `isJobCancelled` after its publish await and
      // skips the cache when cancelled, so it cannot re-cache the
      // outcome afterwards: the purge sticks unless a fresh run for
      // the same analysis is claimed later (which re-arms publishing
      // in `take_jobs`).
      const analysisId = jobAnalysisRef.current.get(jobId);
      if (analysisId !== undefined) {
        const revBefore = getState().revision;
        clearCachedAnalysisResult(analysisId);
        void flushUntilRevision(revBefore, 1000).then(() => publishMcpSnapshotNow(getState()));
      }
      const running = runningRef.current;
      if (running?.jobId === jobId && running.action === "run-analysis") {
        void cancelR();
      }
    }).then((off) => {
      offCancel = off;
    });
    return () => {
      stopped = true;
      offRun?.();
      offCancel?.();
    };
    // `getState` / `cacheAnalysisResult` are captured above and read the
    // latest state through refs, so this effect mounts once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
