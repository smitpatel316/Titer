import { workflowContext } from "../services/context";
import { infoSheetsOf } from "../lib/info-sheets";
// Undo/redo, simulation, method/template/wand, script, and sample-size/power job handlers for MCP dispatch.
import { ANALYSES } from "../stats";
import { SIMULATION_DISTRIBUTIONS, type AnalysisParams, type AnalysisType, type SimulationDistribution, type SimulationSpec } from "../stats/types";
import { simulateTableData, validateSimulationSpec } from "../stats/simulation/simulate";
import { solveSampleSizePower, validateSampleSizeParams } from "../stats/sample-size-power";
import {
  countPopulatedDatasets,
  inferGuidanceFromTable,
  parseGuidanceAnswers,
  recommendTests,
  visibleGuidanceQuestions,
} from "../lib/guidance";
import {
  analysisLabel,
  analysisTypesOfferedForTable,
  pickerValueForAnalysis,
  tableTypesSupportingAnalysis,
} from "../views/analyses";
import { parseProjectText, type ProjectFilePayload } from "../lib/project-file";
import {
  PRISM_METHOD_ZIP_PREFIX,
  extractMethod,
  foreignTemplateMessage,
  methodForTable,
  prismMethodConversionNotes,
  remapGraphOptions,
} from "../lib/template";
import { convertPrism } from "../lib/prism";
import { base64ToBytes } from "../lib/cloud";
import { TEMPLATES, planTemplateApply, templateById } from "../lib/templates";
import { runScript } from "../lib/prism-script";
import { type McpJob } from "../native";
import { missingNodeMessage } from "../lib/missing-node";
import type { ProjectNode, TableData, TableType } from "./types";
import { TABLES } from "../views/tables/index";
import { runWorkflow, serializeWorkflow, validateWorkflow, type Workflow } from "../workflows";
import type { WorkflowHostDeps } from "./workflow-host";
import { createProductionWorkflowHost } from "./workflow-host";

import type { JobCompletion, JobDeps } from "./mcp-dispatch-types";
import {
  argInt,
  argOptNumber,
  argOptString,
  argString,
  argStringArray,
  jobErr,
  settleAfterDispatch,
  tableActions,
  tableNode,
} from "./mcp-dispatch-types";

export async function executeUndo(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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

export async function executeRedo(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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

export async function executeSimulateData(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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

export async function executeApplyMethod(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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
  // Seq 329: a Prism ZIP-format .pzm arrives base64-marked from the Rust
  // reader (read_method_file) — convert it through the .prism reader,
  // and carry the conversion's unsupported sheets back as notes.
  // Seq 702: any other non-Titer content is explained by content.
  let methodProject: ProjectFilePayload;
  let conversionNotes: string[] = [];
  if (text.startsWith(PRISM_METHOD_ZIP_PREFIX)) {
    let converted;
    try {
      converted = await convertPrism(base64ToBytes(text.slice(PRISM_METHOD_ZIP_PREFIX.length)), "method.pzm");
    } catch {
      throw jobErr(job, foreignTemplateMessage("method.pzm", new Uint8Array([0x50, 0x4b, 0x03, 0x04])) ?? "could not be read as a Prism method file.");
    }
    methodProject = converted.project;
    conversionNotes = prismMethodConversionNotes(converted.report);
  } else {
    const foreign = foreignTemplateMessage("method.pzm", text);
    if (foreign) throw jobErr(job, foreign);
    let parsed: ReturnType<typeof parseProjectText>;
    try {
      parsed = parseProjectText(text);
    } catch {
      throw jobErr(job, "could not be read as a method file — it is not a Titer project file.");
    }
    if ("error" in parsed) throw jobErr(job, `could not be read as a method file — ${parsed.error}`);
    methodProject = parsed.project;
  }
  const method = extractMethod(methodProject);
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
        ...(conversionNotes.length ? { conversion_notes: conversionNotes } : {}),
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
      ...(conversionNotes.length ? { conversion_notes: conversionNotes } : {}),
    },
    created: { table_id: tableId },
  };
}

export async function executeApplyTemplate(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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

export async function executeApplyWand(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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

export async function executeBatchRunAnalysis(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  // Batch analyze: one analysis definition on every matching table, as one
  // undo step (the store's `batchRunAnalysis`). The definition must name a
  // concrete test — a picker meta-entry ("compare-many-groups") resolves
  // per table in the UI, so it is refused here instead of guessed.
  const analysisType = argString(job, job.args, "analysis_type") as AnalysisType;
  if (!Object.hasOwn(ANALYSES, analysisType))
    throw new Error(`unknown analysis_type “${analysisType}” — name a concrete test (titer_get_analysis_params lists them).`);
  const tableIds = argStringArray(job, job.args, "table_ids");
  const args = job.args as { params?: unknown; name?: unknown };
  if (args.params !== undefined && (typeof args.params !== "object" || args.params === null || Array.isArray(args.params)))
    throw new Error("“params” must be an object of the analysis's parameters.");
  const params = (args.params ?? {}) as AnalysisParams;
  const name = argOptString(job, job.args, "name");
  const beforeRevision = deps.getState().revision;
  const run =
    deps.batchRunAnalysis ??
    (() => {
      throw new Error("This window can't batch-analyze (no batchRunAnalysis).");
    });
  const report = run(analysisType, params, tableIds, name);
  await settleAfterDispatch(deps, beforeRevision);
  return {
    result: {
      project_id: job.project_id,
      report,
      created: {
        analyses: report.created.map((c) => c.analysisId),
      },
    },
    created: { analysis_ids: report.created.map((c) => c.analysisId) },
  };
}

/** The store-shaped host deps for a workflow run, from the job's
 *  injected actions. Absent actions, there is no host — the run refuses
 *  plainly instead of half-creating nodes. `createTableWithData`'s
 *  declared job-deps type says void; the real store action returns the
 *  new id, and the host needs it, so the id is read back through the
 *  return value when present (the settle-then-read pattern guards the
 *  rest). Export steps fail loudly: no export writer is connected on
 *  the MCP path (the host's pinned behaviour). */
export function workflowHostDeps(job: McpJob, deps: JobDeps): WorkflowHostDeps {
  const actions = deps.actions;
  if (!actions) throw jobErr(job, "this window can't run workflows (no store actions).");
  const createWithData = actions.createTableWithData as unknown as (
    t: TableType,
    d: TableData,
    n: string,
  ) => string;
  return {
    context: deps.context && workflowContext(deps.context),
    getSheets: () => { const state = deps.getState(); return infoSheetsOf(state.nodes, state.rootOrder); },
    createTableWithData: (tableType, data, name) => createWithData(tableType, data, name),
    getNode: (id) => deps.getState().nodes[id],
    updateTable: (id, data, label) => actions.updateTable(id, data, label),
    createAnalysis: (parentId, analysisType, params) =>
      (deps.createAnalysis ?? (() => { throw new Error("This window can't create analyses (no createAnalysis)."); }))(
        parentId,
        analysisType,
        params,
      ),
    renameNode: (id, name) => (deps.renameNode ?? actions.renameNode)(id, name),
    createGraph: (parentId, graphType, options) => actions.createGraph(parentId, graphType, options),
    createFigure: (graphIds) => actions.createFigure(graphIds),
    updateFigure: (id, patch) => actions.updateFigure(id, patch),
    // An injected runner (tests) replaces the real one; production
    // dispatch omits it and the host defaults to stats' runAnalysis.
    ...(deps.run ? { runAnalysis: deps.run } : {}),
  };
}

function workflowArg(job: McpJob): Workflow {
  const raw = (job.args as { workflow?: unknown } | null)?.workflow;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw jobErr(job, "“workflow” must be a workflow object (id, name, steps) — draft one with titer_draft_workflow first.");
  }
  return raw as Workflow;
}

export async function executeDraftWorkflow(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  // Draft a workflow (seq 94): validate the recipe and hand back its
  // canonical `.titer-workflow` file text. Nothing is created or saved —
  // drafting is pure, so an invalid draft reports its issues instead of
  // throwing (the caller fixes and re-drafts).
  void deps;
  const workflow = workflowArg(job);
  const issues = validateWorkflow(workflow);
  if (issues.length) {
    return {
      result: {
        project_id: job.project_id,
        valid: false,
        workflow_id: typeof workflow.id === "string" ? workflow.id : null,
        issues: issues.map((i) => ({ path: i.path, message: i.message })),
      },
    };
  }
  return {
    result: {
      project_id: job.project_id,
      valid: true,
      workflow_id: workflow.id,
      name: workflow.name,
      file: serializeWorkflow(workflow),
    },
  };
}

export async function executeRunWorkflow(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  // Run a saved workflow against run-input tables (seq 94): the
  // production host creates real nodes through the store, one visible
  // step at a time. `inputs` are whole tables ({columns, rows, …});
  // an import step consumes them in order. The run report names every
  // failed/skipped step — completed-with-failures is a reported
  // outcome, not a job error.
  const workflow = workflowArg(job);
  const rawInputs = (job.args as { inputs?: unknown } | null)?.inputs;
  const inputs: TableData[] = Array.isArray(rawInputs) ? (rawInputs as TableData[]) : [];
  const host = createProductionWorkflowHost(workflowHostDeps(job, deps));
  const report = await runWorkflow(workflow, host, { inputs });
  return {
    result: { project_id: job.project_id, report },
    created: {
      nodes: report.steps.filter((s) => s.nodeId).map((s) => s.nodeId),
    },
  };
}

export async function executeRunScript(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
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

export async function executeSampleSizePower(job: McpJob): Promise<JobCompletion> {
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

export async function executeRecommendTests(job: McpJob, getState: JobDeps["getState"]): Promise<JobCompletion> {
  const args = (job.args ?? {}) as Record<string, unknown>;
  const answers = parseGuidanceAnswers(args);
  const rawTableId = args.table_id ?? args.tableId;
  let tableInfo: {
    id: string;
    name: string;
    table_type: string;
    populated_datasets: number;
    inferred_answers: ReturnType<typeof inferGuidanceFromTable>;
  } | null = null;
  let offered: Set<string> | null = null;

  if (rawTableId !== undefined && rawTableId !== null && String(rawTableId).trim() !== "") {
    const tableId = String(rawTableId);
    const node = getState().nodes[tableId];
    if (!node) {
      throw new Error(`${missingNodeMessage("table", tableId)} Ask titer_list_tables for the project's tables.`);
    }
    if (node.type !== "table") {
      throw new Error(`Node “${tableId}” (${node.type}) is not a table — pass a table id from titer_list_tables.`);
    }
    const tableType = node.tableType ?? "column";
    const tableData = node.data ?? { columns: [], rows: [] };
    offered = new Set(analysisTypesOfferedForTable(tableType, tableData));
    tableInfo = {
      id: node.id,
      name: node.name,
      table_type: tableType,
      populated_datasets: countPopulatedDatasets(tableType, tableData),
      inferred_answers: inferGuidanceFromTable(tableType, tableData),
    };
  }

  const recommendations = recommendTests(answers).map((rec) => ({
    analysis: rec.analysis,
    label: analysisLabel(rec.analysis),
    picker_value: pickerValueForAnalysis(rec.analysis),
    why: rec.why,
    caveats: rec.caveats,
    check_first: rec.checkFirst ?? null,
    check_first_label: rec.checkFirst ? analysisLabel(rec.checkFirst) : null,
    supported_table_types: tableTypesSupportingAnalysis(rec.analysis),
    compatible_with_table: offered ? offered.has(rec.analysis) : null,
  }));

  return {
    result: {
      answers,
      table: tableInfo,
      recommendations,
      follow_up_questions: visibleGuidanceQuestions(answers).map((q) => ({
        id: q.id,
        prompt: q.prompt,
        options: q.options,
      })),
    },
  };
}

