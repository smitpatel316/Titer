// Analysis, plugin-analysis, freeze, clone, and repoint job handlers for MCP dispatch.
import { ANALYSES, runAnalysis } from "../stats";
import type { AnalysisParams, AnalysisType } from "../stats/types";
import { prepareAnalysis, runPreparedAnalysis, sameInputs } from "../services/analyses";
import { requireOperation } from "../services/context";
import { infoSheetsOf } from "../lib/info-sheets";
import { repointCandidates } from "../lib/repoint-analysis";
import { validateAnalysisParams } from "../lib/project-file";
import {
  analysisOptionsForTable,
  analysisTypesOfferedForTable,
  countDataGroups,
  hasRowGroups,
  isAnalysisOffered,
} from "../views/analyses";
import {
  getPluginAnalysis,
  isPluginAnalysisId,
  listPluginAnalyses,
  resolveAnalysis,
  resolvePluginParamValues,
  runPluginAnalysisOnTable,
  type PluginParamValues,
} from "../plugins";
import { type McpJob } from "../native";
import { publishAnalysisResult, withdrawAnalysisResult } from "./mcp-publish";
import { groupsOf, readTable, setColumns } from "../lib/dataset";
import { CELL_BACKGROUND_COLORS, isCellBackgroundColor, resultCellBackgroundKey } from "../lib/cell-colors";
import { missingNodeJobMessage, missingNodeMessage } from "../lib/missing-node";

import type { JobCompletion, JobDeps } from "./mcp-dispatch-types";
import { argString, jobErr, optString, reqString, settleAfterDispatch, tableActions } from "./mcp-dispatch-types";

export async function executeListPluginAnalyses(): Promise<JobCompletion> {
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

export async function executeCreatePluginAnalysis(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  if (deps.context) requireOperation(deps.context, "write-analysis");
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
    throw new Error(missingNodeMessage("table", tableId));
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

export async function executeCreateAnalysis(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  if (deps.context) requireOperation(deps.context, "write-analysis");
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
    throw new Error(missingNodeMessage("table", tableId));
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

/** Seq 758: an MCP run must never publish/cache an outcome computed on
 *  data the table no longer holds. The UI route guards this by data-
 *  object identity (`done.data === data` in use-analysis.ts); the MCP
 *  route had only cancellation checks, so a mid-run edit left the
 *  pre-mutation result cached and published as fresh. Freshness is
 *  re-checked after every await (run, publish): "stale" reruns on the
 *  current data (bounded), "gone" (node not in the active project —
 *  project switch or deletion, indistinguishable through JobDeps)
 *  keeps the legacy publish/return with the cache write lost, and a
 *  node frozen mid-run is never overwritten. */
const MAX_RUN_ATTEMPTS = 4;
type Freshness = "fresh" | "stale" | "gone" | "frozen";
function checkFreshness(
  deps: JobDeps,
  analysisId: string,
  capturedData: unknown,
  // Sweep 129 M3: data identity alone missed params / info-constant
  // edits mid-run — the outcome under the old params was published and
  // cached as fresh. `stillCurrent` re-reads those inputs; false is
  // stale exactly like a data edit.
  stillCurrent?: () => boolean,
): Freshness {
  const now = deps.getState().nodes[analysisId];
  if (!now || now.type !== "analysis") return "gone";
  if (now.frozen) return "frozen";
  const parent = now.parentId ? deps.getState().nodes[now.parentId] : undefined;
  const currentData = parent?.type === "table" ? parent.data : undefined;
  if (!sameInputs(capturedData, currentData)) return "stale";
  return stillCurrent && !stillCurrent() ? "stale" : "fresh";
}
function staleError(name: string): Error {
  return new Error(
    `Analysis “${name}” kept changing while it ran (${MAX_RUN_ATTEMPTS} attempts) — it was edited during every run, so no result from this run is published or cached. Run it again.`,
  );
}
/** Undo a publish that turned stale/frozen while in flight (sweep 129
 *  M3): without the withdraw, read-results keeps serving the stale
 *  outcome — on the last attempt, and when a rerun then throws — even
 *  though the job reports failure. */
async function withdrawPublished(deps: JobDeps, analysisId: string, outcome: unknown): Promise<void> {
  await (deps.withdrawResult ?? withdrawAnalysisResult)(analysisId, outcome);
}

export async function executeRunAnalysis(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  if (deps.context) requireOperation(deps.context, "run-analysis");
  const args = (job.args as { analysis_id?: unknown; params?: unknown } | null | undefined) ?? {};
  const analysisId = args.analysis_id;
  if (typeof analysisId !== "string" || !analysisId) {
    throw new Error(`Job ${job.job_id} (run-analysis) has no analysis_id.`);
  }
  const state = deps.getState();
  const node = state.nodes[analysisId];
  if (!node || node.type !== "analysis") {
    throw new Error(missingNodeMessage("analysis", analysisId));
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
    for (let attempt = 1; ; attempt++) {
      const nowNode = deps.getState().nodes[analysisId];
      const liveNode = nowNode?.type === "analysis" ? nowNode : node;
      const pluginParent = liveNode.parentId ? deps.getState().nodes[liveNode.parentId] : undefined;
      const pluginData = pluginParent?.type === "table" ? pluginParent.data : undefined;
      if (!pluginData) {
        throw new Error(`Analysis “${node.name}” has no table to run on.`);
      }
      const pluginParamsAtStart = liveNode.pluginAnalysisParams;
      const pluginStillCurrent = () => {
        const now = deps.getState().nodes[analysisId];
        return (
          now?.type === "analysis" &&
          now.pluginAnalysisId === node.pluginAnalysisId &&
          now.pluginAnalysisParams === pluginParamsAtStart
        );
      };
      const pluginOutcome = await (deps.runPluginAnalysis ?? runPluginAnalysisOnTable)(
        node.pluginAnalysisId,
        pluginData,
        pluginParamsAtStart,
      );
      // A cancel that landed mid-run discards the outcome: publishing
      // or caching it would resurrect a result for a cancelled job
      // (state_q16_cancel_job — Rust purges the session entry on
      // cancel, and the drain's completion report is ignored there).
      if (deps.isJobCancelled?.(job.job_id)) {
        return { result: pluginOutcome, created: { analysis_id: analysisId } };
      }
      if (deps.context) requireOperation(deps.context, "run-analysis");
      const fresh = checkFreshness(deps, analysisId, pluginData, pluginStillCurrent);
      if (fresh === "frozen") {
        throw new Error(`Analysis “${node.name}” was frozen while it ran — its frozen result was left untouched.`);
      }
      if (fresh === "stale") {
        if (attempt >= MAX_RUN_ATTEMPTS) throw staleError(node.name);
        continue;
      }
      await (deps.publishResult ?? publishAnalysisResult)(analysisId, pluginOutcome);
      // Re-check after the publish await: a cancel (or edit, or freeze)
      // that landed while the publish was in flight must not re-cache
      // the outcome — the pre-publish check above cannot see it.
      if (deps.isJobCancelled?.(job.job_id)) {
        return { result: pluginOutcome, created: { analysis_id: analysisId } };
      }
      if (deps.context) {
        try { requireOperation(deps.context, "run-analysis"); }
        catch (err) { await withdrawPublished(deps, analysisId, pluginOutcome); throw err; }
      }
      const afterPublish = checkFreshness(deps, analysisId, pluginData, pluginStillCurrent);
      if (afterPublish === "stale") {
        await withdrawPublished(deps, analysisId, pluginOutcome);
        if (attempt >= MAX_RUN_ATTEMPTS) throw staleError(node.name);
        continue;
      }
      if (afterPublish === "frozen") {
        await withdrawPublished(deps, analysisId, pluginOutcome);
        throw new Error(`Analysis “${node.name}” was frozen while it ran — its frozen result was left untouched.`);
      }
      if (!("error" in pluginOutcome)) {
        deps.cacheAnalysisResult(analysisId, pluginOutcome);
      }
      return { result: pluginOutcome, created: { analysis_id: analysisId } };
    }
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
  if (!type) {
    throw new Error(`Analysis “${node.name}” has no table to run on.`);
  }
  for (let attempt = 1; ; attempt++) {
    const liveState = deps.getState();
    const liveNode = liveState.nodes[analysisId];
    const parentId = liveNode?.type === "analysis" ? liveNode.parentId : node.parentId;
    const parent = parentId ? liveState.nodes[parentId] : undefined;
    const data = parent?.type === "table" ? parent.data : undefined;
    if (!data) {
      throw new Error(`Analysis “${node.name}” has no table to run on.`);
    }
    // A rerun runs on the params as they now stand (sweep 129 M3): if
    // they were edited mid-run — the stale verdict below — the fresh
    // attempt must use the new ones, not the captured ones. Attempt 1
    // keeps `storedParams`: a rerun override was just dispatched and
    // may not be readable back yet.
    if (attempt > 1 && liveNode?.type === "analysis") storedParams = liveNode.analysisParams;
    // Info-constant hooks resolve live, exactly as the analysis view
    // does — a hook that can't resolve is an error, never a guessed number.
    // Re-resolved per attempt, so a rerun sees current constants.
    const sheets = infoSheetsOf(liveState.nodes, liveState.rootOrder);
    const resolved = prepareAnalysis(type, storedParams, sheets);
    if ("error" in resolved) throw new Error(resolved.error);
    // The params/info half of the freshness token (sweep 129 M3): the
    // stored-params object identity, plus the resolved values — an
    // info constant edited mid-run changes the resolution even though
    // neither the data nor the params object moved.
    const paramsAtStart = liveNode?.type === "analysis" ? liveNode.analysisParams : storedParams;
    const resolvedAtStart = resolved.key;
    const stillCurrent = () => {
      const nowState = deps.getState();
      const now = nowState.nodes[analysisId];
      if (now?.type !== "analysis" || now.analysisParams !== paramsAtStart) return false;
      const reResolved = prepareAnalysis(
        type,
        storedParams,
        infoSheetsOf(nowState.nodes, nowState.rootOrder),
      );
      return !("error" in reResolved) && reResolved.key === resolvedAtStart;
    };
    const outcome = await runPreparedAnalysis(type, data, resolved.params, deps.run ?? runAnalysis, deps.context);
    // A cancel that landed mid-run discards the outcome: publishing or
    // caching it would resurrect a result for a cancelled job
    // (state_q16_cancel_job — Rust purges the session entry on cancel,
    // and the drain's completion report is ignored there).
    if (deps.isJobCancelled?.(job.job_id)) {
      return { result: outcome, created: { analysis_id: analysisId } };
    }
    const fresh = checkFreshness(deps, analysisId, data, stillCurrent);
    if (fresh === "frozen") {
      throw new Error(`Analysis “${node.name}” was frozen while it ran — its frozen result was left untouched.`);
    }
    if (fresh === "stale") {
      if (attempt >= MAX_RUN_ATTEMPTS) throw staleError(node.name);
      continue;
    }
    // Await the publish: the result must be in the server's map before
    // this job reports done, or a follow-up `titer_read_results` can see
    // "not_computed" (v1.6 F7).
    await (deps.publishResult ?? publishAnalysisResult)(analysisId, outcome);
    // Re-check after the publish await: a cancel (or edit, or freeze)
    // that landed while the publish was in flight must not re-cache
    // the outcome — the pre-publish check above cannot see it, and the
    // cached copy would be republished by the snapshot and served for
    // a cancelled job. A stale-after-publish outcome is withdrawn
    // (sweep 129 M3) before the rerun — or the failure — reports.
    if (deps.isJobCancelled?.(job.job_id)) {
      return { result: outcome, created: { analysis_id: analysisId } };
    }
    if (deps.context) {
      try { requireOperation(deps.context, "run-analysis"); }
      catch (err) { await withdrawPublished(deps, analysisId, outcome); throw err; }
    }
    const afterPublish = checkFreshness(deps, analysisId, data, stillCurrent);
    if (afterPublish === "stale") {
      await withdrawPublished(deps, analysisId, outcome);
      if (attempt >= MAX_RUN_ATTEMPTS) throw staleError(node.name);
      continue;
    }
    if (afterPublish === "frozen") {
      await withdrawPublished(deps, analysisId, outcome);
      throw new Error(`Analysis “${node.name}” was frozen while it ran — its frozen result was left untouched.`);
    }
    if (!("error" in outcome)) {
      deps.cacheAnalysisResult(analysisId, outcome);
    }
    return { result: outcome, created: { analysis_id: analysisId } };
  }
}

export async function executeFreezeAnalysis(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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
        : missingNodeMessage("analysis", analysisId),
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

export async function executeSetResultCellBackground(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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
        : missingNodeMessage("analysis", analysisId),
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

export async function executeCloneNode(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  // seq 236: one sheet, nothing else — the generic `duplicateNode`
  // store action. Tables and graphs already have their own clone
  // tools (duplicate_table_family / clone_graph).
  const kind = job.action === "clone-analysis" ? "analysis" : "figure";
  const argName = kind === "analysis" ? "analysis_id" : "figure_id";
  const actions = tableActions(job, deps);
  const nodeId = argString(job, job.args, argName);
  const state = deps.getState();
  const node = state.nodes[nodeId];
  if (!node) throw jobErr(job, missingNodeJobMessage(kind, nodeId));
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

export async function executeRepointAnalysis(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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
        : missingNodeMessage("analysis", analysisId),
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
        : missingNodeMessage("table", tableId),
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

