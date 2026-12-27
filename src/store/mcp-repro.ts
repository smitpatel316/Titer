// Reproducibility jobs for the MCP dispatcher (sweep 173 B1, lane 2):
// the RO-Crate / provenance / project-diff / script-preview libraries,
// wired to agents with the same semantics as the File menu entries.
//
// Safety split (the standing default-on policy): reading the provenance
// manifest is read-only and lives in the default-on read group.
// Previewing a script runs on a deep clone, executes no effects and
// reads no files (Import contents are supplied inline) — but it does
// execute the script engine, so since sweep 175 C3 it lives in the
// opt-in destructive group with the other script tools, size-capped.
// Exporting an RO-Crate writes a file (export group, opt-in). Diffing
// reads another project file from disk (project group, opt-in, like
// open/merge). Applying a selective merge can delete sheets, so it
// lives in the destructive group and the Rust side asks first
// (needs_confirm until confirm: true, bound to the project named in
// the warning, like titer_run_script).
import { readText as nativeReadText, writeFile as nativeWriteFile, type McpJob } from "../native";
import { fileName } from "../lib/paths";
import {
  applySelectiveMerge,
  diffProjects,
  FOLDER_DECISION_ID,
  formatProjectDiffMarkdown,
  ORDER_DECISION_ID,
  type SelectiveMergeDecision,
} from "../lib/project-diff";
import { buildProjectProvenance } from "../lib/provenance";
import { parseIncomingProject, roCrateExport } from "../lib/repro-wiring";
import { formatScriptPreviewMarkdown, previewScriptExecution } from "../lib/script-preview";
import { argsOf, jobErr, need } from "./mcp-job-helpers";
import type { DocumentState } from "./mcp-document";
import type { ProjectNode, TableFolder } from "./types";

/** What the reproducibility jobs need from the app, injected so the
 *  node harness can drive them without a webview. */
export interface ReproDeps {
  getState: () => DocumentState;
  /** Read a `.hlx` file's text (default: the native read_text). */
  readText?: (path: string) => Promise<string>;
  /** Write an export file (default: the native write_file). */
  writeFile?: (path: string, data: string | Uint8Array) => Promise<unknown>;
  /** Apply merged content as one undo step (the store's mergeProject). */
  mergeProject?: (doc: {
    nodes: Record<string, ProjectNode>;
    rootOrder: string[];
    childOrder: Record<string, string[]>;
    activeNodeId: string | null;
    tableFolders?: TableFolder[];
  }) => void;
  /** Wait for the store to settle after a dispatch. */
  flush?: () => Promise<void>;
}

function optStringArg(job: McpJob, args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw jobErr(job, `needs ${key} to be a string.`);
  return value;
}

function reqStringArg(job: McpJob, args: Record<string, unknown>, key: string): string {
  const value = optStringArg(job, args, key);
  if (value === undefined || value.trim() === "") throw jobErr(job, `needs a ${key} string.`);
  return value;
}

/** The current project as the reproducibility libraries take it. The
 *  source filePath is deliberately not passed: an exported archive
 *  must not leak the author's filesystem layout (sweep 173 B14). */
function snapshotOf(state: DocumentState) {
  return {
    nodes: state.nodes,
    rootOrder: state.rootOrder,
    childOrder: state.childOrder,
    // Sweep 176 D6: the full payload (minus filePath) — the
    // RO-Crate project.hlx serialized from this snapshot dropped
    // scripts/layouts/folders/projectName/unknowns.
    activeNodeId: state.activeNodeId,
    ...(state.projectName ? { projectName: state.projectName } : {}),
    ...(state.scripts?.length ? { scripts: state.scripts } : {}),
    ...(state.savedLayouts?.length ? { savedLayouts: state.savedLayouts } : {}),
    ...(state.tableFolders?.length ? { tableFolders: state.tableFolders } : {}),
    ...(state.fileUnknowns ? { fileUnknowns: state.fileUnknowns } : {}),
    ...(state.projectUnknowns ? { projectUnknowns: state.projectUnknowns } : {}),
  };
}

/** `titer_read_provenance`: the deterministic provenance manifest —
 *  Titer/R/webR/package versions, per-table SHA-256 over the full
 *  table data, excluded-cell counts, analysis params. Read-only; the
 *  same document File ▸ Export Provenance Manifest writes and an
 *  RO-Crate bundles as provenance.json. */
export async function executeReadProvenance(
  job: McpJob,
  deps: ReproDeps,
): Promise<{ result: Record<string, unknown> }> {
  const provenance = await buildProjectProvenance(snapshotOf(deps.getState()));
  return { result: { project_id: job.project_id, provenance } };
}

/** `titer_export_ro_crate`: write a FAIR RO-Crate 1.1 ZIP archive
 *  (project.hlx, provenance.json, report.md, one canonical CSV per
 *  table, ro-crate-metadata.json with a SHA-256 per bundled file).
 *  Export group (opt-in): it writes a file. The path is resolved by
 *  the Rust side (explicit, or beside the project file). */
export async function executeExportRoCrate(
  job: McpJob,
  deps: ReproDeps,
): Promise<{ result: Record<string, unknown> }> {
  const args = argsOf(job);
  const path = reqStringArg(job, args, "path");
  const title = optStringArg(job, args, "title");
  const description = optStringArg(job, args, "description");
  const state = deps.getState();
  const { bytes, files } = await roCrateExport(snapshotOf(state), {
    title: title?.trim() || state.projectName || undefined,
    description,
  });
  await (deps.writeFile ?? nativeWriteFile)(path, bytes);
  return {
    result: { project_id: job.project_id, path, files, bytes: bytes.byteLength },
  };
}

/** Read + parse the incoming `.hlx` a diff/merge job names. Only
 *  `.hlx` diffs: a Prism import mints fresh node ids, so every sheet
 *  would read as added + removed. */
async function loadIncoming(job: McpJob, deps: ReproDeps, path: string) {
  if (!/\.hlx$/i.test(path.trim()))
    throw jobErr(
      job,
      `“${fileName(path)}” is not a .hlx project file — diff and selective merge compare Titer projects (.hlx) sheet by sheet; use titer_merge_project to append a Prism file's sheets.`,
    );
  let text: string;
  try {
    text = await (deps.readText ?? nativeReadText)(path);
  } catch {
    throw jobErr(job, `“${fileName(path)}” couldn't be read. It may be missing, damaged, or in an encoding Titer can't read.`);
  }
  try {
    return parseIncomingProject(text, fileName(path));
  } catch (err) {
    throw jobErr(job, err instanceof Error ? err.message : String(err));
  }
}

/** `titer_diff_project`: compare this project against another `.hlx`
 *  file, sheet by sheet and cell by cell. Read-only (project group,
 *  opt-in: it reads a file from disk). Changed sheets only, plus the
 *  summary; feed the ids to titer_apply_selective_merge. */
export async function executeDiffProject(
  job: McpJob,
  deps: ReproDeps,
): Promise<{ result: Record<string, unknown> }> {
  const args = argsOf(job);
  const path = reqStringArg(job, args, "path");
  const { incoming, warnings } = await loadIncoming(job, deps, path);
  const report = diffProjects(snapshotOf(deps.getState()), incoming);
  return {
    result: {
      project_id: job.project_id,
      path,
      summary: report.summary,
      order_changed: report.orderChanged,
      // Sweep 175 C15: how to apply an order-only change.
      ...(report.orderChanged
        ? { order_decision_id: ORDER_DECISION_ID }
        : {}),
      // Sweep 179 A1: folder changes are decidable too.
      ...(report.folderChanges
        ? {
            folder_changes: report.folderChanges,
            folder_decision_id: FOLDER_DECISION_ID,
          }
        : {}),
      nodes: report.nodes.filter((node) => node.kind !== "unchanged"),
      markdown: formatProjectDiffMarkdown(report),
      ...(warnings.length > 0 ? { warnings } : {}),
    },
  };
}

/** `titer_apply_selective_merge`: apply per-sheet accept/reject
 *  decisions from a titer_diff_project report onto this project, as
 *  one undo step. Destructive group (opt-in) + confirm on the Rust
 *  side: accepting a "removed" sheet deletes it here. A decision
 *  naming a sheet the fresh diff does not list refuses — the diff it
 *  came from is stale, and guessing would merge the wrong thing. */
export async function executeApplySelectiveMerge(
  job: McpJob,
  deps: ReproDeps,
): Promise<{ result: Record<string, unknown> }> {
  const args = argsOf(job);
  const path = reqStringArg(job, args, "path");
  const rawDecisions = args.decisions;
  if (!rawDecisions || typeof rawDecisions !== "object" || Array.isArray(rawDecisions))
    throw jobErr(job, "needs decisions, an object mapping sheet ids from titer_diff_project to \"accept\" or \"reject\".");
  const decisions: SelectiveMergeDecision = {};
  for (const [id, value] of Object.entries(rawDecisions as Record<string, unknown>)) {
    if (value !== "accept" && value !== "reject")
      throw jobErr(job, `decision for sheet “${id}” must be "accept" or "reject", not ${JSON.stringify(value)}.`);
    decisions[id] = value;
  }
  const state = deps.getState();
  const base = snapshotOf(state);
  const { incoming, warnings } = await loadIncoming(job, deps, path);
  const report = diffProjects(base, incoming);
  const changedIds = new Set(
    report.nodes.filter((node) => node.kind !== "unchanged").map((node) => node.id),
  );
  if (report.orderChanged) changedIds.add(ORDER_DECISION_ID);
  if (report.folderChanges) changedIds.add(FOLDER_DECISION_ID);
  const stale = Object.keys(decisions).filter((id) => !changedIds.has(id));
  if (stale.length > 0)
    throw jobErr(
      job,
      `decisions name sheet(s) the current diff does not list (${stale.join(", ")}) — the project or the file changed since the diff; run titer_diff_project again and decide from the fresh report.`,
    );
  const merged = applySelectiveMerge(base, incoming, decisions);
  if (merged.appliedIds.length > 0) {
    const activeNodeId =
      state.activeNodeId && merged.merged.nodes[state.activeNodeId]
        ? state.activeNodeId
        : (merged.merged.rootOrder[0] ?? null);
    need(job, deps.mergeProject, "apply a selective merge")({
      nodes: merged.merged.nodes,
      rootOrder: merged.merged.rootOrder,
      childOrder: merged.merged.childOrder,
      activeNodeId,
      tableFolders: merged.merged.tableFolders ?? state.tableFolders,
    });
    await deps.flush?.();
  }
  return {
    result: {
      project_id: job.project_id,
      path,
      summary: report.summary,
      applied_ids: merged.appliedIds,
      rejected_ids: merged.rejectedIds,
      reparented_ids: merged.reparentedIds,
      ...(warnings.length > 0 ? { warnings } : {}),
    },
  };
}

/** `titer_preview_script`: dry-run a Prism script on a deep clone and
 *  report what it would create, modify and delete, plus the effects
 *  it would pending (exports, saves, print) — nothing is applied and
 *  no effect executes. Destructive group (opt-in, sweep 175 C3): the
 *  preview still executes the script engine on a clone. `files` supplies Import contents
 *  inline (name → text); the preview never reads the disk. A script
 *  that stops reports ok: false with the line, it does not error the
 *  job — the agent asked what would happen, and that is the answer. */
export function executePreviewScript(
  job: McpJob,
  deps: ReproDeps,
): { result: Record<string, unknown> } {
  const args = argsOf(job);
  const script = reqStringArg(job, args, "script");
  const files: Record<string, string> = {};
  const rawFiles = args.files;
  if (rawFiles !== undefined && rawFiles !== null) {
    if (typeof rawFiles !== "object" || Array.isArray(rawFiles))
      throw jobErr(job, "files must be an object mapping Import file names to their text contents.");
    for (const [name, value] of Object.entries(rawFiles as Record<string, unknown>)) {
      if (typeof value !== "string")
        throw jobErr(job, `files["${name}"] must be the file's text contents, a string.`);
      files[name] = value;
    }
  }
  const state = deps.getState();
  const preview = previewScriptExecution(
    {
      nodes: state.nodes,
      rootOrder: state.rootOrder,
      childOrder: state.childOrder,
      activeNodeId: state.activeNodeId,
      projectName: state.projectName,
      filePath: state.filePath,
    },
    script,
    files,
  );
  const { previewDoc: _previewDoc, ...rest } = preview;
  return {
    result: {
      project_id: job.project_id,
      ...rest,
      markdown: formatScriptPreviewMarkdown(preview),
    },
  };
}
