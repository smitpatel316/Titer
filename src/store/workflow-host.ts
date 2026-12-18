import { insertTable } from "../services/tables";
import { prepareAnalysis, runPreparedAnalysis, sameInputs } from "../services/analyses";
import { requireOperation, type OperationContext } from "../services/context";
// The production WorkflowHost (seq 94 Phase 3 core): adapts the project
// store's own actions to the workflow engine's host surface, so a workflow
// run creates real nodes through the same dispatches the UI uses — visible
// in the sidebar and undoable step by step like work done by hand.
// Analyses run through the same runAnalysis() the UI launcher uses (the
// results view recomputes/caches on open as usual). File export is the one
// capability the store doesn't own headlessly, so the caller injects the
// writer; without one an export step fails loudly in the run report.
import { runAnalysis } from "../stats";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../stats/types";
import { runWorkflow, workflowsForImport, type WorkflowHost } from "../workflows";
import type { ExportRequest, Workflow, WorkflowRunReport } from "../workflows/types";
import type { GraphOptions, GraphType, ProjectNode, Resolution, TableData, TableType } from "./types";

/** The store-shaped surface the host needs. The project store's actions
 *  satisfy it directly; tests supply an in-memory equivalent. */
export interface WorkflowHostDeps {
  context?: OperationContext;
  getSheets?: () => ProjectNode[];
  createTableWithData(tableType: TableType, data: TableData, name: string): string;
  getNode(id: string): ProjectNode | undefined;
  updateTable(id: string, data: TableData, label: string): void;
  createAnalysis(parentId: string, analysisType: AnalysisType, params?: AnalysisParams): string;
  renameNode(id: string, name: string): void;
  createGraph(parentId: string, graphType: GraphType, graphOptions?: GraphOptions): string;
  createFigure(graphIds?: string[]): string;
  updateFigure(id: string, patch: Partial<{ figureTitle: string; dpi: Resolution }>): void;
  /** Writes one export step's file. Absent, an export step fails clearly. */
  exportFile?: (req: ExportRequest) => Promise<{ path: string }>;
  /** The analysis runner (default: stats' runAnalysis). */
  runAnalysis?: (type: AnalysisType, data: TableData, params: AnalysisParams) => Promise<AnalysisOutcome>;
}

/** One macrotask turn so a dispatch's React commit (and the store's
 *  layout-effect state ref behind `getNode`) lands before the engine
 *  reads the write back through `readTableData`. Without it the
 *  verification reads can still see the pre-write state. */
const settleCommit = (): Promise<void> => new Promise<void>((r) => setTimeout(r, 0));

export function createProductionWorkflowHost(deps: WorkflowHostDeps): WorkflowHost {
  const run = deps.runAnalysis ?? runAnalysis;
  const check = (op: Parameters<typeof requireOperation>[1]) => {
    if (deps.context) requireOperation(deps.context, op);
  };
  const actualName = (nodeId: string, fallback: string) => deps.getNode(nodeId)?.name ?? fallback;
  return {
    createTable: async (tableType, data, name) => {
      const nodeId = insertTable(deps.createTableWithData, tableType, data, name ?? "Imported data", deps.context);
      await settleCommit();
      check("read-table");
      return { nodeId, name: actualName(nodeId, name ?? "Imported data") };
    },
    updateTable: async (nodeId, data, label) => {
      check("update-table");
      deps.updateTable(nodeId, data, label ?? "Workflow clean");
      await settleCommit();
    },
    // Seq 759 verification surface (sweep 129 M2 / plane7): without
    // readTableData the engine's create-landed / clean-applied /
    // stale-outcome guards are inert on the production route — a
    // clean on a frozen or deleted table reported "Cleaned" over
    // unchanged data, and a pre-mutation analysis outcome was
    // treated as fresh.
    readTableData: (nodeId) => {
      check("read-table");
      const node = deps.getNode(nodeId);
      return node?.type === "table" ? node.data : undefined;
    },
    createAnalysis: async (tableNodeId, analysisType, params, name) => {
      check("read-table");
      check("write-analysis");
      check("run-analysis");
      const nodeId = deps.createAnalysis(tableNodeId, analysisType, params);
      // The rename decision below reads the node back; the production
      // store commits it only after React renders, so settle first or
      // the lookup misses and the requested name is skipped (Low #245).
      await settleCommit();
      // The step's recorded name wins when the node's test-title differs;
      // the name read back is the node's real name (a refused rename —
      // a sibling already has it — reports the name it kept).
      check("write-analysis");
      if (name !== undefined && actualName(nodeId, name) !== name) deps.renameNode(nodeId, name);
      const table = deps.getNode(tableNodeId);
      const dataAtStart = table?.data;
      const prepared = prepareAnalysis(analysisType, params, deps.getSheets?.() ?? []);
      const initial = deps.getNode(nodeId);
      let outcome: AnalysisOutcome;
      if (!table?.data) outcome = { error: `table “${tableNodeId}” has no data to analyze.` };
      else if (prepared.error !== undefined) outcome = { error: prepared.error };
      else {
        outcome = await runPreparedAnalysis(analysisType, table.data, prepared.params, run, deps.context);
        const live = deps.getNode(nodeId);
        const current = prepareAnalysis(analysisType, params, deps.getSheets?.() ?? []);
        // The runner handles table replacement itself so it can refresh
        // its input for a later independent step. Here we own parameter drift.
        if ((initial && !live) || deps.getNode(tableNodeId)?.data !== dataAtStart ||
            initial?.parentId !== live?.parentId ||
            initial?.analysisParams !== live?.analysisParams ||
            !sameInputs(initial?.analysisType, live?.analysisType, prepared.key, current.key)) {
          outcome = { error: "The analysis inputs changed during execution. The stale result was discarded." };
        }
      }
      return { nodeId, name: actualName(nodeId, name ?? analysisType), outcome };
    },
    createGraph: async (tableNodeId, graphType, options) => {
      check("create-graph");
      const nodeId = deps.createGraph(tableNodeId, graphType, options);
      await settleCommit();
      // Parent drift (M8): a graph dragged under another table during
      // the settle is no longer the step's graph of this table — fail
      // the step loud instead of reporting it under the wrong parent.
      const live = deps.getNode(nodeId);
      if (live && live.parentId !== tableNodeId) {
        throw new Error("The graph was moved to another table while it was being created, so the step was stopped.");
      }
      return { nodeId, name: actualName(nodeId, graphType) };
    },
    createFigure: async (graphNodeIds, opts) => {
      check("create-figure");
      const nodeId = deps.createFigure(graphNodeIds);
      await settleCommit();
      check("create-figure");
      const patch: Partial<{ figureTitle: string; dpi: Resolution }> = {};
      if (opts.title !== undefined) patch.figureTitle = opts.title;
      if (opts.dpi !== undefined) patch.dpi = opts.dpi;
      if (patch.figureTitle !== undefined || patch.dpi !== undefined) deps.updateFigure(nodeId, patch);
      return { nodeId, name: actualName(nodeId, nodeId) };
    },
    exportFile: async (req) => {
      check("export");
      if (!deps.exportFile) throw new Error(`no export writer is connected — “${req.fileName}” was not written.`);
      return deps.exportFile(req);
    },
  };
}

/**
 * The on-import trigger, wired: runs every saved workflow whose
 * on-import trigger matches the imported table, in saved order, each with
 * the imported data as its (single) import input. Non-matching workflows
 * don't run — matchesOnImport is the engine's predicate.
 */
export async function runWorkflowsOnImport(
  deps: WorkflowHostDeps,
  workflows: readonly Workflow[],
  tableType: TableType,
  data: TableData,
): Promise<WorkflowRunReport[]> {
  const host = createProductionWorkflowHost(deps);
  const reports: WorkflowRunReport[] = [];
  for (const workflow of workflowsForImport([...workflows], tableType, data)) {
    reports.push(await runWorkflow(workflow, host, { inputs: [data] }));
  }
  return reports;
}
