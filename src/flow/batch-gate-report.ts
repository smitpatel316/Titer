// Filtered batch-gating report helper over buildBatchGateSummaryTable (Roadmap D4-1c).
import {
  buildBatchGateSummaryTable,
  type BatchGateSample,
  type BatchGateSummaryResult,
} from "./batch-gate";

export interface BatchGateFilterOptions {
  excludedSamples?: ReadonlySet<string>;
  minEvents?: number;
}

export interface BatchGateReport {
  includedCount: number;
  excludedCount: number;
  lowEventSamples: string[];
  summary: BatchGateSummaryResult;
}

export function buildFilteredBatchGateReport(
  samples: readonly BatchGateSample[],
  opts?: BatchGateFilterOptions,
): BatchGateReport {
  const excluded = opts?.excludedSamples ?? new Set<string>();
  const minEvents = opts?.minEvents ?? 100;

  const included = samples.filter((s) => !excluded.has(s.sampleName));
  const lowEventSamples = included
    .filter((s) => !Number.isFinite(s.totalEvents) || s.totalEvents < minEvents)
    .map((s) => s.sampleName);

  const summary = buildBatchGateSummaryTable(included);
  return {
    includedCount: included.length,
    excludedCount: samples.length - included.length,
    lowEventSamples,
    summary,
  };
}
