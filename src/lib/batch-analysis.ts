// Batch analyze — run ONE analysis definition (type + params) on every
// matching table, with a collected per-table report. The generic-definition
// sibling of the Wand (src/lib/wand.ts copies a worked example; this needs
// no example). Pure planner, mirroring wand.ts: offered/minColumns per
// table, every skip named in the report; the store's `batchRunAnalysis`
// action swaps the returned content in as one undo step.
import { ANALYSES, analysisTitle, runAnalysis } from "../stats";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../stats/types";
import { readTable } from "./dataset";
import { PARAM_CHOICES } from "./param-choices";
import { PARAMS, PARAM_DEFAULTS, PARAM_KEYS_BY_ANALYSIS, validateAnalysisParams } from "./project-file-params";
import { analysisOffered } from "./wand";
import type { ProjectNode, TableData } from "../store/types";

/** What a batch run did, per table — loud skips, never silent. */
export interface BatchReport {
  analysisType: AnalysisType;
  created: { tableId: string; tableName: string; analysisId: string; analysisName: string }[];
  skipped: { tableId: string; tableName: string; reason: string }[];
}

export interface BatchResult {
  nodes: Record<string, ProjectNode>;
  childOrder: Record<string, string[]>;
  firstCreatedId: string | null;
  report: BatchReport;
}

interface BatchContent {
  nodes: Record<string, ProjectNode>;
  childOrder: Record<string, string[]>;
}

const deepCopy = <T>(value: T): T =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);

/** `base`, or `base 2`, `base 3`… when a sibling already has it (wand.ts rule). */
function uniqueName(base: string, taken: string[]): string {
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base} ${i}`;
  return name;
}

/** The number of data columns holding numbers — a target with none has no data to analyze. */
function numericColumns(node: ProjectNode): number {
  return node.data ? readTable(node.data).numeric.length : 0;
}

/**
 * Plans one analysis definition over the target tables: a copy of the
 * analysis node lands on each target where the test is offered for its
 * type and its `minColumns` precheck passes; anything else is skipped
 * with a reason. Invalid params throw (joined validation errors) before
 * anything is planned.
 */
export function planBatchAnalysis(
  content: BatchContent,
  analysisType: AnalysisType,
  params: AnalysisParams,
  targetIds: string[],
  name?: string,
  idGen: (type: "analysis") => string = () =>
    `analysis_${Math.random().toString(36).slice(2, 10)}`,
): BatchResult {
  const validated = validateAnalysisParams(analysisType, params);
  if (validated.errors.length) throw new Error(validated.errors.join(" "));
  // The validator canonicalizes choice values (e.g. equation "GAUSSIAN" ->
  // "gaussian"); the batch node must carry the canonical params, exactly as
  // the single-analysis dispatcher does — the runner rejects the raw forms.
  const canonicalParams = validated.params ?? params;
  const { nodes, childOrder } = content;
  const nextNodes: Record<string, ProjectNode> = { ...nodes };
  const nextChildOrder: Record<string, string[]> = Object.fromEntries(
    Object.entries(childOrder).map(([pid, ids]) => [pid, [...ids]]),
  );
  const report: BatchReport = { analysisType, created: [], skipped: [] };
  let firstCreatedId: string | null = null;
  const { label, minColumns } = ANALYSES[analysisType];
  const baseName = name ?? analysisTitle(analysisType, canonicalParams);

  for (const targetId of [...new Set(targetIds)]) {
    const target = nextNodes[targetId];
    if (!target || target.type !== "table") {
      report.skipped.push({ tableId: targetId, tableName: target?.name ?? targetId, reason: "isn't a data table" });
      continue;
    }
    // Analyses needing no columns (minColumns: 0, e.g. plot-function) run on
    // an empty table — the table is only their home — so the numeric-data
    // requirement applies only when the analysis requires numeric columns.
    if (minColumns > 0 && numericColumns(target) === 0) {
      report.skipped.push({ tableId: targetId, tableName: target.name, reason: "has no numeric data" });
      continue;
    }
    const targetType = target.tableType ?? "column";
    if (!analysisOffered(analysisType, targetType)) {
      report.skipped.push({
        tableId: targetId,
        tableName: target.name,
        reason: `“${label}” is not offered for a ${targetType} table`,
      });
      continue;
    }
    if (numericColumns(target) < minColumns) {
      report.skipped.push({
        tableId: targetId,
        tableName: target.name,
        reason: `“${label}” needs at least ${minColumns} column${minColumns === 1 ? "" : "s"} with data`,
      });
      continue;
    }
    const taken = (nextChildOrder[targetId] ?? []).map((id) => nextNodes[id]?.name ?? "");
    const analysisName = uniqueName(baseName, taken);
    const id = idGen("analysis");
    nextNodes[id] = {
      id,
      type: "analysis",
      name: analysisName,
      parentId: targetId,
      analysisType,
      analysisParams: deepCopy(canonicalParams),
    };
    nextChildOrder[targetId] = [...(nextChildOrder[targetId] ?? []), id];
    firstCreatedId ??= id;
    report.created.push({ tableId: targetId, tableName: target.name, analysisId: id, analysisName });
  }

  return { nodes: nextNodes, childOrder: nextChildOrder, firstCreatedId, report };
}

/** One computed outcome per created analysis, or null when it hasn't run yet. */
export type BatchOutcomeInput = AnalysisOutcome | { error: string } | null;

/**
 * The collected per-table results as a Column table's data: one row per
 * created analysis. An outcome that hasn't been computed says so in its
 * row — a batch summary never presents an empty cell as a result.
 */
export function batchResultsTableData(
  report: BatchReport,
  outcomes: ReadonlyMap<string, BatchOutcomeInput>,
): TableData {
  const rows: TableData["rows"] = report.created.map((c) => {
    const outcome = outcomes.get(c.analysisId) ?? null;
    let status = "not computed";
    let pValues = "";
    if (outcome !== null && "error" in outcome) {
      status = `error: ${outcome.error}`;
    } else if (outcome !== null) {
      status = "ok";
      // Select by the structured `p` marker, not label text: a Cox result's
      // "Wald test P" carries p: true without matching /p value/, while
      // unmarked labels that merely contain the words ("P values entered",
      // a threshold) are not results.
      pValues = outcome.stats
        .filter((s) => s.p === true && typeof s.value === "number" && Number.isFinite(s.value))
        .map((s) => s.value as number)
        .join(", ");
    }
    return [null, c.tableName, c.analysisName, status, pValues === "" ? null : pValues];
  });
  return { columns: ["Title", "Table", "Analysis", "Status", "P values"], rows };
}

/** How the async collector finds each created analysis's inputs: the
 *  table's current data (read at collect time, so edits made while the
 *  batch runs are the ones that count), its type and the params it was
 *  created with — or the reason it can no longer run. */
export type BatchCollectResolve = (
  created: BatchReport["created"][number],
) => { data: TableData; analysisType: AnalysisType; params: AnalysisParams } | { error: string };

/**
 * Runs every created analysis to completion, sequentially (the stats
 * engine is one runner shared by the whole app), and collects one
 * outcome per created analysis for `batchResultsTableData`. A failure
 * — the runner throwing, an error outcome, a vanished table — becomes
 * that row's `error:` status; it never aborts the rest of the batch.
 */
export async function collectBatchOutcomes(
  report: BatchReport,
  deps: {
    resolve: BatchCollectResolve;
    run?: (type: AnalysisType, data: TableData, params: AnalysisParams) => Promise<AnalysisOutcome>;
  },
): Promise<Map<string, BatchOutcomeInput>> {
  const run = deps.run ?? runAnalysis;
  const outcomes = new Map<string, BatchOutcomeInput>();
  for (const created of report.created) {
    const resolved = deps.resolve(created);
    if ("error" in resolved) {
      outcomes.set(created.analysisId, { error: resolved.error });
      continue;
    }
    try {
      outcomes.set(created.analysisId, await run(resolved.analysisType, resolved.data, resolved.params));
    } catch (err) {
      outcomes.set(created.analysisId, { error: err instanceof Error ? err.message : String(err) });
    }
  }
  return outcomes;
}

/** One scalar, table-independent parameter the batch dialog can edit:
 *  a choice list, a yes/no, or a (possibly bounded) number — the wizard
 *  question kinds (`choice` / `number`) that mean the same thing on
 *  every target table. Dataset-naming params (`sets`, `y`, `groupBy`,
 *  column lists, equations…) are deliberately absent: they name columns
 *  of ONE table, so sharing one across targets would silently pick the
 *  wrong columns (or none) on the others. Those stay per-table
 *  defaults here and remain editable on each created analysis. */
export interface BatchParamField {
  key: string;
  label: string;
  kind: "choice" | "yesno" | "number";
  choices?: readonly string[];
  min?: number;
  max?: number;
  defaultValue?: string | number | boolean;
}

const PARAM_LABELS: Record<string, string> = {
  posthoc: "Post-hoc test",
  tails: "Tails",
  correction: "Correction",
  method: "Method",
  mode: "Mode",
  model: "Model",
  test: "Test",
  paired: "Paired",
  gaussian: "Assume Gaussian distribution",
  equalVariance: "Assume equal variances",
  effectSizes: "Effect sizes",
  dfMethod: "Denominator degrees of freedom",
  weights: "Weights",
  curveTest: "Curve test",
  design: "Design",
};

const paramLabel = (key: string): string =>
  PARAM_LABELS[key] ??
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase();

/** The editable scalar fields for one test type, in the order the
 *  analysis declares its params. Choice lists are narrowed per type
 *  (`PARAM_CHOICES`) exactly as the MCP validator narrows them, so an
 *  offered value can never be refused by `planBatchAnalysis` for being
 *  another family's — and a value the dialog cannot offer (typed past
 *  a bound, a stale param) still refuses loudly in the preview. */
export function batchParamFields(analysisType: AnalysisType): BatchParamField[] {
  const keys = PARAM_KEYS_BY_ANALYSIS[analysisType] ?? [];
  const narrowed = PARAM_CHOICES[analysisType] ?? {};
  const defaults = PARAM_DEFAULTS[analysisType] ?? {};
  const fields: BatchParamField[] = [];
  for (const key of keys) {
    const kind = PARAMS[key];
    const label = paramLabel(key);
    const dflt = defaults[key];
    const defaultValue =
      typeof dflt === "string" || typeof dflt === "number" || typeof dflt === "boolean" ? dflt : undefined;
    if (kind === "yes/no") {
      fields.push({ key, label, kind: "yesno", defaultValue });
    } else if (Array.isArray(kind)) {
      fields.push({ key, label, kind: "choice", choices: narrowed[key] ?? kind, defaultValue });
    } else if (kind === "number") {
      fields.push({ key, label, kind: "number", defaultValue });
    } else if (typeof kind === "object" && kind !== null && !Array.isArray(kind)) {
      const limits = kind as { min: number; max: number };
      fields.push({ key, label, kind: "number", min: limits.min, max: limits.max, defaultValue });
    }
    // Every other kind names columns, lists, equations or transforms
    // of one table's data — not a shared batch setting (see above).
  }
  return fields;
}

/** The dialog/MCP summary: what landed where, and every skip with its reason. */
export function batchReportMessage(report: BatchReport): string {
  const lines: string[] = [];
  for (const c of report.created) lines.push(`• “${c.tableName}”: “${c.analysisName}” created.`);
  for (const s of report.skipped) lines.push(`• Skipped “${s.tableName}”: ${s.reason}.`);
  return lines.join("\n") || "Nothing was created.";
}
