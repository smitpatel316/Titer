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
import { executeCloseProject, executeImportPrism, executeMergeProject, executeSaveProject } from "./mcp-document";
import {
  executeAddDrawingObject,
  executeAddFloatingNote,
  executeApplyLayout,
  executeArrangeDrawingObjects,
  executeBuildGraph,
  executeCloneGraph,
  executeCreateFigure,
  executeCreateInfoSheet,
  executeDeleteDrawingObject,
  executeDeleteFloatingNote,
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
  executeUpdateFloatingNote,
  executeUpdateGraph,
  executeUpdateInfoSheet,
  executeUpdateLayout,
} from "./mcp-graphs";
import {
  executeCopyGraphImage,
  executeCopyTable,
  executeExportAllGraphs,
  executeExportFigure,
  executeExportGraph,
  executeExportOffice,
  executeInspectOffice,
  executeExportPreflight,
  executeRelinkOffice,
  executeExportTableData,
} from "./mcp-export";
import {
  executeImportFcs,
  executeApplyFlowCompensation,
  executeTransformFlowParameter,
  executePopulationStats,
  executeCreateFlowGate,
  executeListFlowGates,
  executeApplyFlowGates,
  executeExportFlowWorkspace,
  executeExportFlowFcs,
} from "./mcp-flow";
import { executeActivateTab, executeCloseTab, executeListTabs, executeMoveTab, executeOpenTab } from "./mcp-tabs";
import { runWorkbenchCalculator, WORKBENCH_MCP_EXAMPLES } from "../lib/workbench-calculator";
import { WORKBENCH_TOOLS } from "../lib/lab-workbench-registry";
import { executeActivateNode, executeUpdateSheetMetadata } from "./mcp-sheet-meta";
import { executeGetPreferences, executeSetPreference, executeUpdateStatus } from "./mcp-preferences";
import {
  executeDeleteSavedScript,
  executeListSavedScripts,
  executeSaveSavedScript,
} from "./mcp-saved-scripts";
import {
  executeApplySelectiveMerge,
  executeDiffProject,
  executeExportRoCrate,
  executePreviewScript,
  executeReadProvenance,
  type ReproDeps,
} from "./mcp-repro";
import {
  executeDuplicateGalleryGraphs,
  executeListGallery,
  executeListTemplates,
  executeManageTemplateFolders,
  executeSaveAsTemplate,
} from "./mcp-templates-gallery";
import { defaultExportIo } from "./mcp-export";
import {
  executeCreateTableFolder,
  executeDeleteTableFolder,
  executeListTableFolders,
  executeSetTableFolder,
  executeUpdateTableFolder,
} from "./mcp-folders";
import {
  cancelR,
  isNative,
  mcpCompleteJob,
  mcpTakeJobs,
  onMcpCancelJob,
  onMcpRunJob,
  type McpJob,
} from "../native";
import { publishMcpSnapshotNow } from "./mcp-publish";
import { recordMcpToolUsed } from "../lib/telemetry-usage";
import { operationContext, requireOperation, type Operation, type OperationContext } from "../services/context";

/** The capabilities every MCP job context carries — the same set the
 *  UI workflow context grants, export included, so a workflow export
 *  step reaches the host's writer check instead of a missing grant. */
export const MCP_JOB_GRANTS: readonly Operation[] = [
  "create-table", "read-table", "run-analysis", "write-analysis", "update-table", "create-graph", "create-figure", "export",
];

/** The operation context for one MCP job, bound to the active tab. */
export function mcpJobContext(
  jobId: string,
  current: () => { projectId: string; revision: number },
): OperationContext {
  return operationContext("mcp", current, jobId, MCP_JOB_GRANTS);
}
import { useProjectActions, useProjectStore } from "./use-project-store";

export { waitForRevision, type JobCompletion, type JobDeps } from "./mcp-dispatch-types";
import {
  optString,
  reqString,
  toDocumentDeps,
  toExportDeps,
  toFlowDeps,
  toFolderDeps,
  toSheetMetaDeps,
  toGraphDeps,
  toMergeDeps,
  toTabsDeps,
  waitForRevision,
  type JobCompletion,
  type JobDeps,
} from "./mcp-dispatch-types";
import {
  executeCloneNode,
  executeCreateAnalysis,
  executeCreatePluginAnalysis,
  executeFreezeAnalysis,
  executeListPluginAnalyses,
  executeRepointAnalysis,
  executeRunAnalysis,
  executeSetResultCellBackground,
} from "./mcp-dispatch-analyses";
import {
  executeCheckTableCompatibility,
  executeConvertNestedImport,
  executeConvertToNested,
  executeCreateTable,
  executeDeleteNode,
  executeDuplicateFamily,
  executeEditTable,
  executeFreezeTable,
  executeImportDataFile,
  executeRefreshLinkedData,
  executeRenameNode,
  executeReorderNodes,
  executeWriteTable,
} from "./mcp-dispatch-tables";
import {
  executeApplyMethod,
  executeApplyTemplate,
  executeApplyWand,
  executeBatchRunAnalysis,
  executeDraftWorkflow,
  executeRunWorkflow,
  executeRecommendTests,
  executeRedo,
  executeRunScript,
  executeSampleSizePower,
  executeSimulateData,
  executeUndo,
} from "./mcp-dispatch-project";


/** M8 inventory: every MCP job action classified against the
 *  operation context. Mutating actions map to the closest operation
 *  capability and are refused before dispatch when the context
 *  lacks the grant, was cancelled, or the project changed since it
 *  was bound — previously most mutations bypassed the context
 *  entirely (only create/run-analysis and table creation checked
 *  it), so a tab switch or a narrow plugin context could still
 *  rename, delete, or rewrite. The MCP principal's context grants
 *  every operation, so for MCP this binds project identity and
 *  cancellation; the plugin principal only ever reaches
 *  run-analysis / create-analysis / import-data-file, whose grants
 *  match their maps below. Async actions additionally re-check
 *  inside their executors where a post-await write exists
 *  (run-analysis freshness, import receipts); the remaining
 *  post-await writes are documented in
 *  docs/mcp-operation-context.md. */
export const MCP_ACTION_OPERATIONS: Readonly<Record<string, Operation>> = {
  "create-plugin-analysis": "write-analysis",
  "create-analysis": "write-analysis",
  "run-analysis": "run-analysis",
  "freeze-analysis": "write-analysis",
  "set-result-cell-background": "write-analysis",
  "freeze-table": "update-table",
  "clone-analysis": "write-analysis",
  "clone-figure": "create-figure",
  "repoint-analysis": "write-analysis",
  "save-project": "export",
  "import-prism": "create-table",
  "import-data-file": "create-table",
  "import-fcs": "create-table",
  "apply-flow-compensation": "update-table",
  "transform-flow-parameter": "update-table",
  "flow-population-stats": "create-table",
  "create-flow-gate": "update-table",
  "apply-flow-gates": "update-table",
  "export-flow-workspace": "export",
  "export-flow-fcs": "export",
  "merge-project": "create-table",
  "close-project": "export",
  "create-table": "create-table",
  "write-table": "update-table",
  "edit-table": "update-table",
  "refresh-linked-data": "update-table",
  "duplicate-family": "create-table",
  "convert-to-nested": "update-table",
  "convert-nested-import": "create-table",
  "rename-node": "update-table",
  "delete-node": "update-table",
  "reorder-nodes": "update-table",
  "undo": "update-table",
  "redo": "update-table",
  "build-graph": "create-graph",
  "regenerate-graphs": "create-graph",
  "update-graph": "create-graph",
  "clone-graph": "create-graph",
  "unify-graphs": "create-graph",
  "freeze-graph": "create-graph",
  "freeze-figure": "create-figure",
  "add-drawing-object": "create-graph",
  "update-drawing-object": "create-graph",
  "delete-drawing-object": "create-graph",
  "arrange-drawing-objects": "create-graph",
  "add-floating-note": "create-graph",
  "update-floating-note": "create-graph",
  "delete-floating-note": "create-graph",
  "create-figure": "create-figure",
  "update-figure": "create-figure",
  "save-layout": "create-graph",
  "apply-layout": "create-graph",
  "rename-layout": "create-graph",
  "update-layout": "create-graph",
  "delete-layout": "create-graph",
  "create-info-sheet": "create-table",
  "update-info-sheet": "update-table",
  "simulate-data": "create-table",
  "apply-method": "write-analysis",
  "apply-template": "write-analysis",
  "apply-wand": "write-analysis",
  "batch-run-analysis": "run-analysis",
  "run-workflow": "run-analysis",
  "run-script": "update-table",
  "save-saved-script": "update-table",
  "delete-saved-script": "update-table",
  "export-graph": "export",
  "export-figure": "export",
  "export-all-graphs": "export",
  "export-office": "export",
  "relink-office": "export",
  "export-table-data": "export",
  "copy-graph-image": "export",
  "copy-table": "export",
  "create-table-folder": "update-table",
  "update-table-folder": "update-table",
  "delete-table-folder": "update-table",
  "set-table-folder": "update-table",
  "update-sheet-metadata": "update-table",
  "save-as-template": "export",
  "duplicate-gallery-graphs": "create-graph",
  "export-ro-crate": "export",
  "apply-selective-merge": "update-table",
};

/** Actions that mutate nothing (pure reads/drafts) plus the tab
 *  actions, which change project identity by design and so cannot
 *  be bound to the context's project. Everything not listed here
 *  or in MCP_ACTION_OPERATIONS is an unknown action and throws. */
export const MCP_READONLY_ACTIONS: readonly string[] = [
  "noop",
  "inspect-office",
  "export-preflight",
  "list-plugin-analyses",
  "check-table-compatibility",
  "list-flow-gates",
  "list-regenerable-graphs",
  "list-layouts",
  "list-table-folders",
  "list-tabs",
  "open-tab",
  "close-tab",
  "activate-tab",
  "move-tab",
  "activate-node",
  "get-preferences",
  "update-status",
  "list-templates",
  "list-gallery",
  "list-saved-scripts",
  "draft-workflow",
  "sample-size-power",
  "workbench-calculator",
  "recommend-tests",
  "read-provenance",
  "diff-project",
  "preview-script",
];

/** Actions that mutate app-level settings, not the project: no
 *  operation capability fits, and binding them to the context's
 *  project would refuse a settings change after a tab switch. The
 *  allowlist group is their gate (settings, default-on). Every
 *  dispatch case is classified in exactly one of
 *  MCP_ACTION_OPERATIONS, MCP_READONLY_ACTIONS or this list — the
 *  store-action vs dispatch recount pin enforces it. */
export const MCP_APP_LEVEL_ACTIONS: readonly string[] = [
  "set-preference",
  "manage-template-folders",
];

/** The reproducibility jobs' deps, from the job deps — state, the
 *  document IO (read the other .hlx, write the archive) and the merge
 *  action for a selective merge. */
function toReproDeps(deps: JobDeps): ReproDeps {
  return {
    getState: deps.getState,
    readText: deps.io?.readText,
    writeFile: deps.exportIo?.writeFile ?? deps.io?.writeFile,
    mergeProject: deps.mergeProject ?? deps.actions?.mergeProject,
    flush: deps.flush,
  };
}

/** Execute one job. Throws with a plain-language message when the job
 *  cannot run — the dispatcher reports that as the job's error. */
export async function executeJob(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  // Anonymous usage telemetry (Plane 10, Lane B): count this tool
  // toward the distinct-tools bucket. The name is compared in session
  // memory only and never stored or sent; consent-gated and
  // fail-silent inside the recorder.
  recordMcpToolUsed(job.action);
  const operation = MCP_ACTION_OPERATIONS[job.action];
  if (operation && deps.context) requireOperation(deps.context, operation);
  switch (job.action) {
    case "noop":
      // The L0 stub: proves the Rust→frontend→Rust round-trip end to end.
      return { result: { ok: true } };
    case "list-plugin-analyses":
      return executeListPluginAnalyses();
    case "create-plugin-analysis":
      return executeCreatePluginAnalysis(job, deps);
    case "create-analysis":
      return executeCreateAnalysis(job, deps);
    case "run-analysis":
      return executeRunAnalysis(job, deps);
    case "freeze-analysis":
      return executeFreezeAnalysis(job, deps);
    case "set-result-cell-background":
      return executeSetResultCellBackground(job, deps);
    case "freeze-table":
      return executeFreezeTable(job, deps);
    case "clone-analysis":
    case "clone-figure":
      return executeCloneNode(job, deps);
    case "repoint-analysis":
      return executeRepointAnalysis(job, deps);
    case "save-project": {
      const args = (job.args ?? {}) as { path?: unknown; format?: unknown };
      return executeSaveProject(
        toDocumentDeps(deps),
        { path: optString(args.path, "path"), format: optString(args.format, "format") },
        job.project_id,
      );
    }
    case "import-prism": {
      const args = (job.args ?? {}) as { path?: unknown };
      return executeImportPrism(toDocumentDeps(deps), { path: reqString(args.path, "path") }, job.project_id);
    }
    case "import-data-file":
      return executeImportDataFile(job, deps);
    case "import-fcs": {
      const args = (job.args ?? {}) as { path?: unknown; sample_id?: unknown; name?: unknown; dataset?: unknown };
      return executeImportFcs(toFlowDeps(deps), args, job.project_id);
    }
    case "apply-flow-compensation": {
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
      const args = (job.args ?? {}) as {
        sample_id?: unknown;
        parameter?: unknown;
        kind?: unknown;
        params?: unknown;
      };
      return executeTransformFlowParameter(toFlowDeps(deps), args, job.project_id);
    }
    case "flow-population-stats": {
      const args = (job.args ?? {}) as { sample_id?: unknown; populations?: unknown; name?: unknown };
      return executePopulationStats(toFlowDeps(deps), args, job.project_id);
    }
    case "create-flow-gate": {
      const args = (job.args ?? {}) as { sample_id?: unknown; population?: unknown };
      return executeCreateFlowGate(toFlowDeps(deps), args, job.project_id);
    }
    case "list-flow-gates": {
      const args = (job.args ?? {}) as { sample_id?: unknown };
      return executeListFlowGates(toFlowDeps(deps), args, job.project_id);
    }
    case "apply-flow-gates": {
      const args = (job.args ?? {}) as { sample_id?: unknown };
      return executeApplyFlowGates(toFlowDeps(deps), args, job.project_id);
    }
    case "export-flow-workspace": {
      const args = (job.args ?? {}) as { sample_ids?: unknown; path?: unknown; group_name?: unknown };
      return executeExportFlowWorkspace(toFlowDeps(deps), args, job.project_id);
    }
    case "export-flow-fcs": {
      const args = (job.args ?? {}) as { sample_id?: unknown; population_id?: unknown; path?: unknown };
      return executeExportFlowFcs(toFlowDeps(deps), args, job.project_id);
    }
    case "merge-project": {
      const args = (job.args ?? {}) as { path?: unknown };
      return executeMergeProject(toMergeDeps(deps), { path: reqString(args.path, "path") }, job.project_id);
    }
    case "close-project": {
      const args = (job.args ?? {}) as { save?: unknown };
      return executeCloseProject(toDocumentDeps(deps), { save: optString(args.save, "save") }, job.project_id);
    }
    case "create-table":
      return executeCreateTable(job, deps);
    case "write-table":
      return executeWriteTable(job, deps);
    case "edit-table":
      return executeEditTable(job, deps);
    case "check-table-compatibility":
      return executeCheckTableCompatibility(job, deps);
    case "refresh-linked-data":
      return executeRefreshLinkedData(job, deps);
    case "duplicate-family":
      return executeDuplicateFamily(job, deps);
    case "convert-to-nested":
      return executeConvertToNested(job, deps);
    case "convert-nested-import":
      return executeConvertNestedImport(job, deps);
    case "rename-node":
      return executeRenameNode(job, deps);
    case "delete-node":
      return executeDeleteNode(job, deps);
    case "reorder-nodes":
      return executeReorderNodes(job, deps);
    case "undo":
      return executeUndo(job, deps);
    case "redo":
      return executeRedo(job, deps);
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
    case "add-floating-note":
      return executeAddFloatingNote(job, toGraphDeps(deps));
    case "update-floating-note":
      return executeUpdateFloatingNote(job, toGraphDeps(deps));
    case "delete-floating-note":
      return executeDeleteFloatingNote(job, toGraphDeps(deps));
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
    case "list-table-folders":
      return executeListTableFolders(job, toFolderDeps(deps));
    case "create-table-folder":
      return executeCreateTableFolder(job, toFolderDeps(deps));
    case "update-table-folder":
      return executeUpdateTableFolder(job, toFolderDeps(deps));
    case "delete-table-folder":
      return executeDeleteTableFolder(job, toFolderDeps(deps));
    case "set-table-folder":
      return executeSetTableFolder(job, toFolderDeps(deps));
    case "list-tabs":
      return executeListTabs(job, toTabsDeps(deps));
    case "open-tab":
      return executeOpenTab(job, toTabsDeps(deps));
    case "close-tab":
      return executeCloseTab(job, toTabsDeps(deps));
    case "activate-tab":
      return executeActivateTab(job, toTabsDeps(deps));
    case "move-tab":
      return executeMoveTab(job, toTabsDeps(deps));
    case "update-sheet-metadata":
      return executeUpdateSheetMetadata(job, toSheetMetaDeps(deps));
    case "activate-node":
      return executeActivateNode(job, toSheetMetaDeps(deps));
    case "get-preferences":
      return executeGetPreferences(job);
    case "set-preference":
      return executeSetPreference(job);
    case "update-status":
      return executeUpdateStatus(job);
    case "list-templates":
      return executeListTemplates(job, { getState: deps.getState });
    case "manage-template-folders":
      return executeManageTemplateFolders(job);
    case "save-as-template":
      return executeSaveAsTemplate(job, {
        getState: deps.getState,
        exportIo: deps.exportIo ?? defaultExportIo,
      });
    case "list-gallery":
      return executeListGallery(job, { getState: deps.getState });
    case "duplicate-gallery-graphs":
      return executeDuplicateGalleryGraphs(job, {
        getState: deps.getState,
        duplicateGalleryGraphs: deps.actions?.duplicateGalleryGraphs,
      });
    case "create-info-sheet":
      return executeCreateInfoSheet(job, toGraphDeps(deps));
    case "update-info-sheet":
      return executeUpdateInfoSheet(job, toGraphDeps(deps));
    case "simulate-data":
      return executeSimulateData(job, deps);
    case "apply-method":
      return executeApplyMethod(job, deps);
    case "apply-template":
      return executeApplyTemplate(job, deps);
    case "apply-wand":
      return executeApplyWand(job, deps);
    case "batch-run-analysis":
      return executeBatchRunAnalysis(job, deps);
    case "run-workflow":
      return executeRunWorkflow(job, deps);
    case "draft-workflow":
      return executeDraftWorkflow(job, deps);
    case "run-script":
      return executeRunScript(job, deps);
    case "list-saved-scripts":
      return executeListSavedScripts(job, { getState: deps.getState });
    case "save-saved-script":
      return executeSaveSavedScript(job, {
        getState: deps.getState,
        setScripts: deps.actions?.setScripts,
      });
    case "delete-saved-script":
      return executeDeleteSavedScript(job, {
        getState: deps.getState,
        setScripts: deps.actions?.setScripts,
      });
    case "export-graph":
      return executeExportGraph(job, toExportDeps(deps));
    case "export-figure":
      return executeExportFigure(job, toExportDeps(deps));
    case "export-all-graphs":
      return executeExportAllGraphs(job, toExportDeps(deps));
    case "export-office":
      return executeExportOffice(job, toExportDeps(deps));
    case "inspect-office":
      return executeInspectOffice(job, toExportDeps(deps));
    case "export-preflight":
      return executeExportPreflight(job, toExportDeps(deps));
    case "relink-office":
      return executeRelinkOffice(job, toExportDeps(deps));
    case "export-table-data":
      return executeExportTableData(job, toExportDeps(deps));
    case "copy-graph-image":
      return executeCopyGraphImage(job, toExportDeps(deps));
    case "copy-table":
      return executeCopyTable(job, toExportDeps(deps));
    case "sample-size-power":
      return executeSampleSizePower(job);
    case "workbench-calculator": {
      const args = (job.args ?? {}) as { tool_id?: unknown; input?: unknown };
      const toolId = typeof args.tool_id === "string" ? args.tool_id : "";
      if (!toolId || toolId === "list") {
        return { result: { tools: WORKBENCH_TOOLS.map((t) => ({ id: t.id, title: t.title, category: t.category, description: t.description, example_input: WORKBENCH_MCP_EXAMPLES[t.id] })) } };
      }
      const result = runWorkbenchCalculator(toolId, args.input ?? {});
      if (result && typeof result === "object" && "error" in result) throw new Error(String((result as { error: unknown }).error));
      return { result: { tool_id: toolId, result } };
    }
    case "recommend-tests":
      return executeRecommendTests(job, deps.getState);
    case "read-provenance":
      return executeReadProvenance(job, toReproDeps(deps));
    case "export-ro-crate":
      return executeExportRoCrate(job, toReproDeps(deps));
    case "diff-project":
      return executeDiffProject(job, toReproDeps(deps));
    case "apply-selective-merge":
      return executeApplySelectiveMerge(job, toReproDeps(deps));
    case "preview-script":
      return executePreviewScript(job, toReproDeps(deps));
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
  const batchRunAnalysis = actions.batchRunAnalysis;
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
                context: mcpJobContext(job.job_id, () => ({
                  projectId: actions.getTabEntries().find(t => t.active)?.id ?? "", revision: getState().revision,
                })),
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
                batchRunAnalysis,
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
