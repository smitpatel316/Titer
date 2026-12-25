// Headless project / document work for the MCP dispatcher (v1.6.0 L2,
// GAP-4): save, Prism import and close, as the L0 dispatch jobs
// `save-project`, `import-prism` and `close-project` execute them.
//
// These mirror the matching `useDocument` flows (`save`, `importPrismFile`,
// `confirmDiscard`) minus everything a human does: no format-nudge prompt
// (the format is explicit, or the file's own), no path picker (the path is
// an argument), no alerts. A writer's failure is thrown with the writer's
// own message — a project that cannot go to `.pzfx` is never silently
// saved as `.hlx` instead.
//
// The close job settles the save question for the window. The native window
// close handler consumes the approval once before it visits any tabs.
import { convertPrism, loadPrismZip, type ConvertReport } from "../lib/prism";
import { parsePzfx } from "../lib/pzfx";
import { parsePzf } from "../lib/pzf";
import {
  planGraphRegeneration,
  planPzfxGraphs,
  regenPlanCounts,
  setRegenPlans,
} from "../lib/prism-graph-regen";
import { formatWriteReport, type PrismWriteIssue, type PrismWriteReport } from "../lib/prism-write-report";
import pkg from "../../package.json" with { type: "json" };
const packageVersion = pkg.version;
import { formatPzfxWriteReport, writePzfx } from "../lib/pzfx-write";
import { parseProjectText, serializeProjectFile } from "../lib/project-file";
import { isAbsolutePath, normalizePath, rebaseLinkedImageNodes } from "../lib/linked-image";
import { formatMergeReport, mergeProjects } from "../lib/project-merge";
import { foreignTemplateMessage, prismTemplateReadMessage } from "../lib/template";
import { fileName, fileTitle, sameFilePath } from "../lib/paths";
import { recordExport, recordImport } from "../lib/telemetry-usage";
import * as native from "../native";
import type { ProjectNode, ProjectScript, SavedLayout, TableFolder } from "./types";

/** The project as a document job sees it: the store state, nothing more. */
export interface DocumentState {
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
  activeNodeId: string | null;
  projectName?: string;
  /** The project's saved Prism scripts (seq 228) — a save must carry them,
   *  or an MCP save would silently drop what the GUI saved. */
  scripts?: ProjectScript[];
  /** Saved layouts + table folders (seq 459/954) — a save must carry
   *  them, or an MCP save would silently drop what the GUI saved. */
  savedLayouts?: SavedLayout[];
  tableFolders?: TableFolder[];
  fileUnknowns?: Record<string, unknown>;
  projectUnknowns?: Record<string, unknown>;
  filePath: string | null;
  isDirty: boolean;
  revision: number;
  /** The last opening's failure, if this window's file failed to load — the
   *  same message the GUI shows. Null once a file loads. The test harness's
   *  hand-built states omit it, so it stays optional here. */
  openError?: string | null;
  /** Why undo history is shorter than the edits made (L8 memory budgets),
   *  or null. Published so a model client sees the cap was hit, not just
   *  that Undo stopped short. Optional like `openError`. */
  undoNotice?: string | null;
}

/** The native IO a document job needs, injectable so the node test harness
 *  can drive these jobs without a webview (defaults: the real calls). */
export interface DocumentIo {
  writeFile: (path: string, data: string | Uint8Array) => Promise<unknown>;
  appVersion: () => Promise<string>;
  readText: (path: string) => Promise<string>;
  readPrismText: (path: string) => Promise<string>;
  readPrismBytes: (path: string) => Promise<Uint8Array>;
  /** A data file's (`.csv`, `.tsv`, `.txt`, `.dat`, `.prn`) text, for import. */
  readDataText: (path: string) => Promise<string>;
  /** A data file's (`.xlsx`) bytes, for import — a ZIP, so text won't do. */
  readDataBytes: (path: string) => Promise<Uint8Array>;
  /** The shell's working directory, to resolve a relative save target
   *  against the folder the native writer would use. */
  currentDir?: () => Promise<string>;
}

export const defaultDocumentIo: DocumentIo = {
  writeFile: native.writeFile,
  currentDir: native.currentDir,
  appVersion: native.appVersion,
  readText: native.readText,
  readPrismText: native.readPrismText,
  readPrismBytes: native.readPrismBytes,
  readDataText: native.readDataText,
  readDataBytes: native.readDataBytes,
};

export interface DocumentDeps {
  getState: () => DocumentState;
  /** The store's `loadProject` (import replaces the project). */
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
    filePath: string | null;
    edited?: boolean;
  }) => void;
  /** The store's `markProjectSaved`. */
  markSaved: (filePath: string | null, revision: number) => void;
  hasDirtyBackgroundTabs?: () => boolean;
  io: DocumentIo;
}

export type SaveFormat = "hlx" | "prism" | "pzfx";

// ── Close bypass ─────────────────────────────────────────────────────────

const CLOSE_ALLOWANCE_MS = 30_000;
type McpCloseAllowance = "discard" | "clean";
let mcpCloseAllowance: { mode: McpCloseAllowance; expiresAt: number } | null = null;

/** Consume the approval for a window close, including any background tabs. */
export function consumeMcpCloseAllowance(): McpCloseAllowance | null {
  const allowance = mcpCloseAllowance;
  mcpCloseAllowance = null;
  return allowance && Date.now() <= allowance.expiresAt ? allowance.mode : null;
}

// ── Save ─────────────────────────────────────────────────────────────────

/** A save format the agent asked for, or a plain refusal naming the three. */
export function parseSaveFormat(format: string): SaveFormat {
  switch (format.toLowerCase()) {
    case "hlx":
      return "hlx";
    case "prism":
      return "prism";
    case "pzfx":
      return "pzfx";
    default:
      throw new Error(`Unknown save format “${format}” — use "hlx", "prism" or "pzfx".`);
  }
}

function extOf(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? path;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** Where a save goes, and in what format. Resolution order: an explicit
 *  `format`, then the Save As path's extension, then the current file's
 *  extension. A format and a path that disagree are refused — `.pzfx`
 *  bytes never land in a `.hlx` file (or the reverse). An untitled project
 *  has no file, so it needs a path (Save As, as the UI does on first Save). */
export function resolveSaveTarget(
  currentFile: string | null,
  pathArg: string | undefined,
  formatArg: SaveFormat | undefined,
  cwd?: string | null,
): { target: string; format: SaveFormat } {
  const target = pathArg ?? currentFile;
  if (!target) {
    throw new Error(`This project has no file yet — pass "path" to save it (Save As).`);
  }
  const pathExt = extOf(target);
  const isSaveExt = (ext: string): ext is SaveFormat => ext === "hlx" || ext === "prism" || ext === "pzfx";
  const currentExt = currentFile ? extOf(currentFile) : "";
  const format =
    formatArg ?? (isSaveExt(pathExt) ? pathExt : undefined) ?? (isSaveExt(currentExt) ? currentExt : undefined);
  if (!format) {
    throw new Error(
      `“${fileName(target)}” has no save format — pass "format" ("hlx", "prism" or "pzfx") or a "path" ending in one of those.`,
    );
  }
  if (pathExt && pathExt !== format) {
    throw new Error(
      `“${fileName(target)}” ends in .${pathExt}, not .${format} — pass a "path" ending in .${format} to save as ${format}, or save with format "${pathExt}".`,
    );
  }
  const withExt = pathExt ? target : `${target}.${format}`;
  // A relative target resolves against the writer's working directory
  // (the caller supplies it): rebasing linked refs and marking the
  // project saved must use that absolute path, or the save reports
  // success while relative links silently point beside the copy. The
  // result is normalized (`..` folded) either way — the folder the
  // writer actually uses. `cwd` distinguishes "not supplied" (undefined:
  // a harness with no shell cwd keeps the relative spelling) from
  // "supplied but unavailable" (null: refuse loudly, never guess).
  if (!isAbsolutePath(withExt)) {
    if (cwd === null) {
      throw new Error(
        `“${fileName(withExt)}” is a relative path and Titer's working directory isn't available to resolve it against — pass an absolute path.`,
      );
    }
    if (cwd) return { target: normalizePath(`${cwd.replace(/[\\/]+$/, "")}/${withExt}`), format };
    return { target: normalizePath(withExt), format };
  }
  return { target: normalizePath(withExt), format };
}

/** The write report as `titer_save_project` returns it (Mansi P0 #6, MCP
 *  side): the writer's report in snake_case — the same content the UI save
 *  dialog shows — plus the UI's verbatim summary text, so an agent learns
 *  what was written and what was dropped without re-reading the file.
 *  `null` for `.hlx`: the native format has no writer report, everything
 *  is written. */
export interface SaveWriteReport {
  tables_written: string[];
  analyses_written: string[];
  analyses_not_written: string[];
  /** Graphs/layouts present but not written, named (seq 289). */
  graphs_not_written: string[];
  layouts_not_written: string[];
  /** Saved layout style presets not written — present only when the
   *  project holds any (parity2 workflow-fidelity). */
  saved_layouts_not_written?: string[];
  /** Table folders not written — present only when the project holds
   *  any (seq 954/289); the tables are written, ungrouped. */
  folders_not_written?: string[];
  info_sheets_written: string[];
  issues: PrismWriteIssue[];
  /** The UI's verbatim report text (`formatWriteReport` / `formatPzfxWriteReport`). */
  summary: string;
}

/** Map a writer's report to the MCP shape. The summary keeps the UI's
 *  wording — including the prism-vs-pzfx difference in the
 *  analyses-not-written line — so the two surfaces never drift apart. */
export function toSaveWriteReport(report: PrismWriteReport, format: "prism" | "pzfx"): SaveWriteReport {
  return {
    tables_written: report.tables,
    analyses_written: report.analyses,
    analyses_not_written: report.analysesNotWritten,
    graphs_not_written: report.graphsNotWritten ?? [],
    layouts_not_written: report.layoutsNotWritten ?? [],
    ...(report.savedLayoutsNotWritten?.length
      ? { saved_layouts_not_written: report.savedLayoutsNotWritten }
      : {}),
    ...(report.foldersNotWritten?.length ? { folders_not_written: report.foldersNotWritten } : {}),
    info_sheets_written: report.infoSheets,
    issues: report.issues,
    summary: format === "prism" ? formatWriteReport(report) : formatPzfxWriteReport(report),
  };
}

/** The project's bytes in `format`, built by the TS writers — the same
/** The project's bytes in `format`, built by the TS writers — the same
 *  writers the UI save uses — plus the writer's report for `.prism` /
 *  `.pzfx` (which tables/analyses were written, which analyses were
 *  dropped and why). `.hlx` has no writer report (`null`). Throws the
 *  writer's own error (e.g. a project with no data tables cannot go to
 *  `.pzfx`); a table mixing Y formats splits into one table per format
 *  instead of refusing (seq 163). */
export async function buildSaveBytes(
  state: DocumentState,
  format: SaveFormat,
  version: string,
  /** Where the bytes will land: a Save As rebases relative
   *  linked-image refs to the target folder (seq 725 fix), exactly as
   *  the GUI save does. Omitted, refs ride as they stand. */
  targetPath?: string,
): Promise<{ bytes: Uint8Array; writeReport: SaveWriteReport | null }> {
  const payload = {
    nodes:
      format === "hlx" && targetPath
        ? rebaseLinkedImageNodes(state.nodes, state.filePath, targetPath)
        : state.nodes,
    rootOrder: state.rootOrder,
    childOrder: state.childOrder,
    activeNodeId: state.activeNodeId,
    projectName: state.projectName,
    scripts: state.scripts,
    savedLayouts: state.savedLayouts,
    tableFolders: state.tableFolders,
    fileUnknowns: state.fileUnknowns,
    projectUnknowns: state.projectUnknowns,
  };
  switch (format) {
    case "hlx":
      return { bytes: new TextEncoder().encode(serializeProjectFile(payload)), writeReport: null };
    case "prism": {
      const { writePrism } = await import("../lib/prism-write");
      const written = await writePrism(payload, version);
      return { bytes: written.bytes, writeReport: toSaveWriteReport(written.report, "prism") };
    }
    case "pzfx": {
      const written = await writePzfx(payload, version);
      return { bytes: written.bytes, writeReport: toSaveWriteReport(written.report, "pzfx") };
    }
  }
}

/** The `save-project` job: write the project and mark it saved. Returns
 *  the tool's output shape (`{ project_id, file_path, format, revision,
 *  write_report }`) — `write_report` is the writer's report for
 *  `.prism`/`.pzfx` saves, `null` for `.hlx`. */
export async function executeSaveProject(
  deps: DocumentDeps,
  args: { path?: string; format?: string },
  projectId: string,
): Promise<{ result: unknown }> {
  const formatArg = args.format === undefined ? undefined : parseSaveFormat(args.format);
  const state = deps.getState();
  // A relative save target resolves against the shell's working
  // directory (what the native writer would use) before any rebasing.
  // No cwd source in the io deps (a test harness), or one that fails
  // (the native wrapper outside the shell), leaves the target relative
  // — the pre-fix behaviour — rather than refusing a save outright.
  const targetMayBeRelative =
    (args.path !== undefined && !isAbsolutePath(args.path)) ||
    (state.filePath !== null && !isAbsolutePath(state.filePath));
  const cwd = targetMayBeRelative
    ? deps.io.currentDir
      ? await deps.io.currentDir().catch(() => undefined)
      : undefined
    : undefined;
  const { target, format } = resolveSaveTarget(state.filePath, args.path, formatArg, cwd);
  const version = await deps.io.appVersion().catch(() => packageVersion);
  const revision = state.revision;
  // Read the project only now, after the format is settled: bytes are
  // built from the state as it is at write time, as the UI save does.
  const { bytes, writeReport } = await buildSaveBytes(deps.getState(), format, version, target);
  try {
    await deps.io.writeFile(target, bytes);
  } catch (err) {
    throw new Error(
      `“${fileName(target)}” couldn't be saved there (${err instanceof Error ? err.message : String(err)}). Try another folder.`,
    );
  }
  deps.markSaved(target, revision);
  // Anonymous usage telemetry (Plane 10, Lane B): an explicit-path
  // MCP save is an export, by format enum only. A pathless re-save of
  // the working file is not counted.
  if (args.path !== undefined) recordExport(format);
  return { result: { project_id: projectId, file_path: target, format, revision, write_report: writeReport } };
}

// ── Prism import ─────────────────────────────────────────────────────────

/** The import report as the tool's `warnings`: the converter's issues,
 *  plus the things `formatReport` names that aren't issues (unsupported
 *  analyses, untransferred graphs/layouts, ignored sheets). */
export function importWarnings(report: ConvertReport): string[] {
  const warnings = report.issues.map((i) => i.message);
  if (report.analysesUnsupported.length) {
    warnings.push(`Analyses not transferred: ${report.analysesUnsupported.join("; ")}`);
  }
  if (report.graphsNotTransferred) {
    warnings.push(
      `Graphs not transferred: ${report.graphsNotTransferred}${report.graphNamesNotTransferred?.length ? ` — ${report.graphNamesNotTransferred.join(", ")}` : ""} — re-create in Titer (graph data is stored in a binary format Prism does not document).`,
    );
  }
  if (report.layoutsNotTransferred) {
    warnings.push(
      `Layouts not transferred: ${report.layoutsNotTransferred}${report.layoutNamesNotTransferred?.length ? ` — ${report.layoutNamesNotTransferred.join(", ")}` : ""} — Regenerate graphs… can rebuild each as a figure when its graphs regenerate.`,
    );
  }
  if (report.orphanSheetsIgnored || report.unreferencedTablesIgnored) {
    warnings.push(
      `Ignored: ${report.orphanSheetsIgnored} orphan sheet(s) and ${report.unreferencedTablesIgnored} unreferenced table(s) that document.json doesn't list.`,
    );
  }
  return warnings;
}

/** How long a file read may take before the import job fails instead of
 *  hanging (seq 248): a local read is well under this, even for a large
 *  file — a longer wait means the read is blocked, not slow. */
export const FILE_READ_TIMEOUT_MS = 60_000;

/** Reads a file, or fails after `FILE_READ_TIMEOUT_MS` with the likely
 *  cause (seq 248): on macOS the first read of a file in Documents,
 *  Desktop or Downloads pops a permission prompt ("Titer would like to
 *  access…") and the read waits until it is answered — so an unanswered
 *  prompt used to wedge the whole app. The shell read is async now, so
 *  the app stays responsive; this timeout ends the job in ERROR instead
 *  of leaving it wedged in the serial job drain. */
export async function readFileWithTimeout<T>(read: () => Promise<T>, path: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                `“${fileName(path)}” couldn't be read in time — macOS may be waiting on a permission prompt for Documents, Desktop or Downloads. Answer the prompt (Allow), or move the file out of the protected folder and retry.`,
              ),
            ),
          FILE_READ_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** A Prism file read, with the seq 248 timeout (see `readFileWithTimeout`). */
export const PRISM_READ_TIMEOUT_MS = FILE_READ_TIMEOUT_MS;

/** Reads a Prism file, or fails after `PRISM_READ_TIMEOUT_MS` with the
 *  likely cause (seq 248) — see `readFileWithTimeout`. */
export async function readPrismWithTimeout<T>(read: () => Promise<T>, path: string): Promise<T> {
  return readFileWithTimeout(read, path);
}

/** The `import-prism` job: read a Prism file and load it as this window's
 *  (untitled, edited) project — the same as File ▸ Import Prism File, minus
 *  the dialog. A dirty project refuses: an import replaces the project, and
 *  the agent must save or close it first. Returns the tool's output shape
 *  (`{ imported_tables, warnings, regenerable_graphs,
 *  graphs_not_regenerable }`) — the regen counts say whether to offer the
 *  graph-regeneration step, and the plans are recorded in the import-time
 *  registry for `titer_list_regenerable_graphs` /
 *  `titer_regenerate_graphs` (seq 291). */
export async function executeImportPrism(
  deps: DocumentDeps,
  args: { path: string },
  projectId: string,
): Promise<{ result: unknown }> {
  const ext = extOf(args.path);
  if (ext !== "prism" && ext !== "pzfx" && ext !== "pzf") {
    throw new Error(`“${fileName(args.path)}” is not a Prism file — import a .prism, .pzfx or .pzf file.`);
  }
  if (deps.getState().isDirty) {
    throw new Error(
      "This project has unsaved changes — save it with titer_save_project, or close it, then import.",
    );
  }
  if (ext === "prism") {
    const bytes = await readPrismWithTimeout(() => deps.io.readPrismBytes(args.path), args.path);
    let converted;
    try {
      // One unzip for the import and the regen planning.
      const zip = await loadPrismZip(bytes, fileTitle(args.path));
      converted = await convertPrism(bytes, fileTitle(args.path), zip);
      converted.graphPlans = await planGraphRegeneration(zip, converted);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : "This file couldn't be imported.");
    }
    const counts = regenPlanCounts(converted.graphPlans ?? []);
    deps.loadProject({ ...converted.project, filePath: null, edited: true });
    // After the load: `loadProject` clears the registry, so the fresh
    // plans are recorded here, keyed by this window's project id.
    setRegenPlans(projectId, converted.graphPlans ?? []);
    // Anonymous usage telemetry (Plane 10, Lane B): a successful
    // .prism import, by format enum only.
    recordImport(ext);
    return {
      result: {
        imported_tables: converted.report.tables,
        warnings: importWarnings(converted.report),
        regenerable_graphs: counts.regenerable,
        graphs_not_regenerable: counts.notRegenerable,
      },
    };
  }
  if (ext === "pzf") {
    const bytes = await readPrismWithTimeout(() => deps.io.readPrismBytes(args.path), args.path);
    const imported = parsePzf(bytes);
    if (imported.tables.length === 0) {
      throw new Error(imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.");
    }
    deps.loadProject({ ...imported.project, filePath: null, edited: true });
    // Anonymous usage telemetry (Plane 10, Lane B): a successful
    // .pzf import, by format enum only.
    recordImport(ext);
    return { result: { imported_tables: imported.tables, warnings: imported.issues.map((i) => i.message) } };
  }
  const text = await readPrismWithTimeout(() => deps.io.readPrismText(args.path), args.path);
  const imported = parsePzfx(text);
  if (imported.tables.length === 0) {
    throw new Error(imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.");
  }
  const plans = planPzfxGraphs(imported);
  imported.graphPlans = plans;
  const counts = regenPlanCounts(plans);
  deps.loadProject({ ...imported.project, filePath: null, edited: true });
  setRegenPlans(projectId, plans);
  // Anonymous usage telemetry (Plane 10, Lane B): a successful
  // .pzfx import, by format enum only.
  recordImport(ext);
  return {
    result: {
      imported_tables: imported.tables,
      warnings: imported.issues.map((i) => i.message),
      regenerable_graphs: counts.regenerable,
      graphs_not_regenerable: counts.notRegenerable,
    },
  };
}

// ── Merge ────────────────────────────────────────────────────────────────

/** What the `merge-project` job needs: the project as it is now, the
 *  store's `mergeProject` action (one undo step), and the file reads. */
export interface MergeDeps {
  getState: () => DocumentState;
  /** The store's `mergeProject` (File ▸ Merge, seq 180). */
  mergeProject: (doc: {
    nodes: Record<string, ProjectNode>;
    rootOrder: string[];
    childOrder: Record<string, string[]>;
    activeNodeId: string | null;
    tableFolders?: TableFolder[];
  }) => void;
  io: DocumentIo;
}

/** The `merge-project` job: read another project file and append its
 *  sheets to this one — the same as File ▸ Merge, minus the dialog.
 *  A `.hlx` / `.pzt` file merges as a project; a `.prism` / `.pzfx` /
 *  `.pzf` file is converted first, then merged (the import report's
 *  issues ride along in `warnings`). Unlike an import, this never
 *  discards the project, so a dirty project merges fine. Returns the
 *  merge report as the tool's output (`merged_*` counts, the merged
 *  names, and what was renamed, skipped or dropped — and why). */
export async function executeMergeProject(
  deps: MergeDeps,
  args: { path: string },
  projectId: string,
): Promise<{ result: unknown }> {
  const ext = extOf(args.path);
  if (ext !== "hlx" && ext !== "pzt" && ext !== "prism" && ext !== "pzfx" && ext !== "pzf") {
    throw new Error(
      `“${fileName(args.path)}” is not a project file — merge a .hlx or .pzt project, or a .prism, .pzfx or .pzf Prism file.`,
    );
  }
  // Prism's rule: the file to merge "must not be open" — merging this
  // window's own file would duplicate every sheet under an asterisk.
  const openPath = deps.getState().filePath;
  if (openPath && sameFilePath(openPath, args.path)) {
    throw new Error(`“${fileName(args.path)}” is already open in this window — merge a file that isn't open.`);
  }
  const sourceName = fileTitle(args.path);
  let incoming: {
    nodes: Record<string, ProjectNode>;
    rootOrder: string[];
    childOrder: Record<string, string[]>;
    activeNodeId: string | null;
  };
  const warnings: string[] = [];
  if (ext === "prism") {
    const bytes = await readPrismWithTimeout(() => deps.io.readPrismBytes(args.path), args.path);
    let converted;
    try {
      converted = await convertPrism(bytes, sourceName);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : "This file couldn't be imported.");
    }
    incoming = converted.project;
    warnings.push(...importWarnings(converted.report));
  } else if (ext === "pzfx") {
    const text = await readPrismWithTimeout(() => deps.io.readPrismText(args.path), args.path);
    const imported = parsePzfx(text);
    if (imported.tables.length === 0) {
      throw new Error(imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.");
    }
    incoming = imported.project;
    warnings.push(...imported.issues.map((i) => i.message));
  } else if (ext === "pzf") {
    // Seq 787 (decision implemented): a legacy .pzf merges like a .pzfx —
    // converted by the .pzf reader first (its per-table warnings, the
    // short-column naming included, ride along), then appended.
    const bytes = await readPrismWithTimeout(() => deps.io.readPrismBytes(args.path), args.path);
    const imported = parsePzf(bytes);
    if (imported.tables.length === 0) {
      throw new Error(imported.issues.map((i) => i.message).join("\n") || "No tables in this file could be imported.");
    }
    incoming = imported.project;
    warnings.push(...imported.issues.map((i) => i.message));
  } else {
    let text: string;
    try {
      text = await deps.io.readText(args.path);
    } catch (err) {
      // Seq 702: a Prism-native .pzt, marked by the shell at read time.
      const prismTemplate = prismTemplateReadMessage(err, fileName(args.path));
      if (prismTemplate) throw new Error(prismTemplate);
      throw new Error(`“${fileName(args.path)}” couldn't be read. It may be damaged, or in an encoding Titer can't read.`);
    }
    // Seq 702: a foreign .pzt is explained by content, as in the GUI merge.
    if (ext === "pzt") {
      const foreign = foreignTemplateMessage(fileName(args.path), text);
      if (foreign) throw new Error(foreign);
    }
    let parsed;
    try {
      parsed = parseProjectText(text);
    } catch {
      throw new Error("This file is damaged or isn't a valid Titer project.");
    }
    if ("error" in parsed) throw new Error(parsed.error);
    incoming = parsed.project;
    warnings.push(...parsed.issues.map((i) => i.message));
  }
  const state = deps.getState();
  // A converted Prism file can come back with no sheets at all (the .hlx
  // and .pzfx readers refuse empties themselves, above): nothing to merge
  // is a refusal, not a "Merged 0 sheets" report.
  if (Object.keys(incoming.nodes).length === 0) {
    throw new Error(`“${fileName(args.path)}” has no sheets to merge.`);
  }
  const merged = mergeProjects(
    {
      nodes: state.nodes,
      rootOrder: state.rootOrder,
      childOrder: state.childOrder,
      activeNodeId: state.activeNodeId,
      tableFolders: state.tableFolders,
    },
    incoming,
    sourceName,
    args.path,
  );
  deps.mergeProject({
    nodes: merged.nodes,
    rootOrder: merged.rootOrder,
    childOrder: merged.childOrder,
    activeNodeId: merged.activeNodeId,
    tableFolders: merged.tableFolders,
  });
  // Anonymous usage telemetry (Plane 10, Lane B): a successful MCP
  // merge (an import), by format enum only.
  recordImport(args.path);
  const { report } = merged;
  return {
    result: {
      project_id: projectId,
      source: sourceName,
      merged_tables: report.tables.length,
      merged_analyses: report.analyses.length,
      merged_graphs: report.graphs.length,
      merged_figures: report.figures.length,
      merged_info_sheets: report.infoSheets.length,
      merged_samples: report.samples.length,
      merged: [...report.tables, ...report.analyses, ...report.graphs, ...report.figures, ...report.infoSheets, ...report.samples],
      renamed: report.renamed,
      skipped: report.skipped,
      dropped: report.dropped,
      warnings,
      report: formatMergeReport(report),
    },
  };
}

// ── Close ────────────────────────────────────────────────────────────────

/** The `close-project` job: settle the save question, then arm the close
 *  bypass — Rust closes the window once this job reports done. `save`
 *  omitted on a dirty project answers `{ needs_confirm: true }` instead of
 *  closing (the tool returns that as its output); `save: "save"` saves back
 *  in the current format first (an untitled project has no file, so the
 *  save throws plainly and the window stays open). */
export async function executeCloseProject(
  deps: DocumentDeps,
  args: { save?: string },
  projectId: string,
): Promise<{ result: unknown }> {
  const save = args.save;
  if (save !== undefined && save !== "save" && save !== "discard") {
    throw new Error(`Unknown save choice “${save}” — use "save" or "discard", or omit it to be asked.`);
  }
  const state = deps.getState();
  const dirtyBackground = deps.hasDirtyBackgroundTabs?.() ?? false;
  if (!save && (state.isDirty || dirtyBackground)) {
    return {
      result: { project_id: projectId, closed: false, needs_confirm: true, warning: "unsaved changes" },
    };
  }
  if (save === "save") {
    if (dirtyBackground) {
      throw new Error("Save the unsaved background tabs before closing the window with save.");
    }
    await executeSaveProject(deps, {}, projectId);
  }
  mcpCloseAllowance = { mode: save === "discard" ? "discard" : "clean", expiresAt: Date.now() + CLOSE_ALLOWANCE_MS };
  return { result: { project_id: projectId, closed: true } };
}
