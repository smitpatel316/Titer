import { resolveAnalysisParams } from "../lib/info-sheets";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../stats/types";
import type { ProjectNode, TableData } from "../store/types";
import { requireOperation, type OperationContext } from "./context";

// One resolution rule for display keys, dispatch and workflow execution.
// A constant edit matters even when the stored parameters are referentially equal.
export function prepareAnalysis(
  type: AnalysisType | undefined,
  params: AnalysisParams | undefined,
  sheets: ProjectNode[],
) {
  const result = resolveAnalysisParams(params, type, sheets);
  if ("error" in result) return { error: result.error, key: JSON.stringify([type, null, result.error]) };
  return { params: result.params, key: JSON.stringify([type, result.params ?? null]) };
}

export function sameInputs(data: unknown, live: unknown, key?: string, liveKey?: string) {
  return data === live && key === liveKey;
}

export async function runPreparedAnalysis<P extends AnalysisParams | undefined>(
  type: AnalysisType,
  data: TableData,
  params: P,
  run: (type: AnalysisType, data: TableData, params: P) => Promise<AnalysisOutcome>,
  context?: OperationContext,
) {
  if (context) requireOperation(context, "run-analysis");
  const outcome = await run(type, data, params);
  if (context) requireOperation(context, "run-analysis");
  return outcome;
}
