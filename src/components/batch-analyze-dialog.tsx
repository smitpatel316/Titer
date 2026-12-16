// Batch Analyze: run ONE analysis definition (a test choice + its default
// settings) on every checked target table, as one undo step, with a live
// offered/skipped preview. Applying creates the analysis nodes through
// the store's batchRunAnalysis (the #140 planner) and, when asked, runs
// them to completion and lands a collected-results table
// ("Batch results") built by batchResultsTableData — per-table ok/error
// rows, never a blank masquerading as a result. Default settings only:
// edit a created analysis afterward (its params dialog) to change its
// options. Follows the Wand dialog's shape (menu table pre-checked).
import * as React from "react";
import { ANALYSES } from "../stats";
import type { AnalysisType } from "../stats/types";
import { Button, Checkbox, Field, Input, Select } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { alert } from "../native";
import { useOutline, useProjectStore } from "../store/use-project-store";
import {
  batchReportMessage,
  batchResultsTableData,
  collectBatchOutcomes,
  planBatchAnalysis,
  type BatchReport,
} from "../lib/batch-analysis";
import { analysisOffered } from "../lib/wand";

const TESTS = (Object.entries(ANALYSES) as [AnalysisType, { label: string }][]).map(([value, spec]) => ({
  value,
  label: spec.label,
}));

export function BatchAnalyzeDialog() {
  const store = useProjectStore();
  const { selector, closeSelector, batchRunAnalysis, createTableWithData } = store;
  const { tables } = useOutline();
  const [testType, setTestType] = React.useState<AnalysisType>("descriptive-statistics");
  const [name, setName] = React.useState("");
  const [targets, setTargets] = React.useState<ReadonlySet<string>>(new Set());
  const [collect, setCollect] = React.useState(true);

  const open = selector?.kind === "batch-analyze";
  const targetTableId = open ? selector.tableId : "";
  // Latest nodes for the async collector: reads at collect time see the
  // tables as they are then, not as they were when Apply was clicked.
  const nodesRef = React.useRef(store.nodes);
  nodesRef.current = store.nodes;

  // A fresh dialog each time it opens: the menu's table is the (only)
  // pre-checked target, and the test defaults to the first one offered
  // for that table's type.
  React.useEffect(() => {
    if (!open) return;
    setName("");
    setCollect(true);
    setTargets(new Set([targetTableId]));
    const originType = nodesRef.current[targetTableId]?.tableType ?? "column";
    const first = TESTS.find((t) => analysisOffered(t.value, originType));
    if (first) setTestType(first.value);
  }, [open, targetTableId, tables]);

  // Live offered/skipped preview: a dry run of the very planner Apply
  // dispatches through, so the preview cannot disagree with the run.
  // Invalid default params for the chosen test surface here, loudly,
  // and disable Apply. useMemo on [testType, targets, name, nodes]:
  // nodes changes identity on every dispatch, which is exactly when a
  // preview should refresh.
  const nodes = store.nodes;
  const childOrder = store.childOrder;
  const preview = React.useMemo((): { report?: BatchReport; error?: string } => {
    if (!open || targets.size === 0) return {};
    try {
      const planned = planBatchAnalysis(
        { nodes, childOrder },
        testType,
        {},
        [...targets],
        name.trim() || undefined,
        () => "preview",
      );
      return { report: planned.report };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }, [open, testType, targets, name, nodes, childOrder]);

  if (!open) return null;

  const canApply = targets.size > 0 && preview.error === undefined && preview.report !== undefined;

  const apply = () => {
    if (!canApply) return;
    let report: BatchReport;
    try {
      report = batchRunAnalysis(testType, {}, [...targets], name.trim() || undefined);
    } catch (err) {
      void alert(
        "Couldn't Batch Analyze",
        err instanceof Error ? err.message : "The batch could not be planned.",
        "error",
      );
      return;
    }
    closeSelector();
    if (!collect || report.created.length === 0) {
      void alert("Batch analyze", batchReportMessage(report), "info");
      return;
    }
    // Async completion: run each created analysis, then land the
    // collected-results table. Per-analysis failures are rows in that
    // table (error: …), never a swallowed batch.
    void (async () => {
      try {
        const outcomes = await collectBatchOutcomes(report, {
          resolve: (created) => {
            const table = nodesRef.current[created.tableId];
            if (!table?.data) {
              return { error: `table “${created.tableName}” no longer exists` };
            }
            return { data: table.data, analysisType: report.analysisType, params: {} };
          },
        });
        createTableWithData("column", batchResultsTableData(report, outcomes), "Batch results");
        void alert(
          "Batch analyze",
          `${batchReportMessage(report)}\n\nCollected results are in the “Batch results” table.`,
          "info",
        );
      } catch (err) {
        void alert(
          "Batch results not collected",
          `${batchReportMessage(report)}\n\nThe collected-results table could not be created: ${err instanceof Error ? err.message : String(err)}`,
          "error",
        );
      }
    })();
  };

  return (
    <Dialog
      open
      onClose={closeSelector}
      onReturn={apply}
      title="Batch Analyze"
      description="Run one test on several tables at once, with their default settings."
      footer={
        <Button variant="accent" disabled={!canApply} onClick={apply}>
          Batch Analyze
        </Button>
      }
    >
      <Field label="Test">
        <Select
          value={testType}
          onChange={(value) => setTestType(value as AnalysisType)}
          options={TESTS}
          placeholder="Choose a test…"
        />
      </Field>
      <Field label="Name for the new analyses">
        <Input
          value={name}
          placeholder="Optional — the test's own name"
          onChange={(e) => setName(e.target.value)}
          aria-label="Name for the new analyses"
        />
      </Field>
      <div className="flex flex-col gap-2">
        <span className="text-regular">Apply to:</span>
        {tables.map((t) => (
          <label key={t.id} className="flex items-center gap-2 text-regular">
            <Checkbox
              checked={targets.has(t.id)}
              onChange={(checked) =>
                setTargets((prev) => {
                  const next = new Set(prev);
                  if (checked) next.add(t.id);
                  else next.delete(t.id);
                  return next;
                })
              }
            />
            {t.name}
          </label>
        ))}
      </div>
      {preview.error !== undefined && (
        <p className="text-regular" role="alert">
          {preview.error}
        </p>
      )}
      {preview.report && (
        <div className="flex flex-col gap-1">
          {preview.report.created.map((c) => (
            <p key={c.tableId} className="text-regular text-secondary">
              • “{c.tableName}”: will create “{c.analysisName}”.
            </p>
          ))}
          {preview.report.skipped.map((s) => (
            <p key={s.tableId} className="text-regular text-secondary">
              • Skipped “{s.tableName}”: {s.reason}.
            </p>
          ))}
          {preview.report.created.length === 0 && preview.report.skipped.length === 0 && (
            <p className="text-regular text-secondary">Nothing to apply yet.</p>
          )}
        </div>
      )}
      <label className="flex items-center gap-2 text-regular">
        <Checkbox checked={collect} onChange={(checked) => setCollect(checked)} />
        Also run them and create a “Batch results” table
      </label>
      <p className="text-regular text-secondary">
        Runs with default settings. Edit a created analysis afterward to change its options.
      </p>
    </Dialog>
  );
}
