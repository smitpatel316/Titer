// Batch Analyze: run ONE analysis definition (a test choice + its default
// settings) on every checked target table, as one undo step, with a live
// offered/skipped preview. Applying creates the analysis nodes through
// the store's batchRunAnalysis (the #140 planner) and, when asked, runs
// them to completion and lands a collected-results table
// ("Batch results") built by batchResultsTableData — per-table ok/error
// rows, never a blank masquerading as a result. The dialog edits the
// test's scalar settings (choice / yes-no / number params — see
// batchParamFields); dataset-naming settings (which columns or sets)
// stay per-table defaults, editable on each created analysis afterward.
// Follows the Wand dialog's shape (menu table pre-checked).
import * as React from "react";
import { ANALYSES } from "../stats";
import type { AnalysisParams, AnalysisType } from "../stats/types";
import { Button, Checkbox, Field, Input, NumberInput, Select } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { alert } from "../native";
import { useOutline, useProjectStore } from "../store/use-project-store";
import {
  batchParamFields,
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

/** One tab's Batch Analyze input, kept while that tab's selector
 *  stays open (sweep 132: sessions are per tab). */
interface BatchSession {
  tableId: string;
  testType: AnalysisType;
  name: string;
  paramValues: Record<string, unknown>;
  targets: ReadonlySet<string>;
  collect: boolean;
}

export function BatchAnalyzeDialog() {
  const store = useProjectStore();
  const { selector, closeSelector, batchRunAnalysis, createTableWithDataInTab, getTabState } = store;
  const { tables } = useOutline();
  const [testType, setTestType] = React.useState<AnalysisType>("descriptive-statistics");
  const [name, setName] = React.useState("");
  const [targets, setTargets] = React.useState<ReadonlySet<string>>(new Set());
  const [collect, setCollect] = React.useState(true);
  // The test's scalar settings, shared by every target. Absent = the
  // runner's default; setting a field stores it, clearing it (the
  // "Default" choice, an emptied number) removes it again.
  const [paramValues, setParamValues] = React.useState<Record<string, unknown>>({});
  const paramFields = React.useMemo(() => batchParamFields(testType), [testType]);
  const setParam = (key: string, value: unknown) =>
    setParamValues((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });

  const open = selector?.kind === "batch-analyze";
  const targetTableId = open ? selector.tableId : "";
  // Latest nodes for the open-time reset (the origin table's type).
  // The async collector does NOT read this: it reads the origin tab
  // by id at collect time (sweep 131), so a tab switch mid-collect
  // cannot resolve the created analyses against another project.
  const nodesRef = React.useRef(store.nodes);
  nodesRef.current = store.nodes;

  // A fresh dialog each time it opens: the menu's table is the (only)
  // pre-checked target, and the test defaults to the first one offered
  // for that table's type. Reset ONLY on a fresh open (sweep 131):
  // the effect used to depend on the outline's `tables`, so any
  // outline change while the dialog was open (a rename, a new table)
  // wiped the user's name/settings/targets; and switching tabs away
  // and back re-ran it too. Sessions are keyed PER TAB (sweep 132):
  // the sweep-131 single slot remembered one {tabId, tableId}, so
  // switching between two tabs that BOTH had the dialog open
  // overwrote the slot and returning to the first tab reset its
  // input — the very loss the session exists to prevent. Each tab's
  // session snapshots its input on the way out and restores it on
  // return, while that tab's selector still says batch-analyze;
  // once it closes there (or the tab goes), the next open in that
  // tab starts fresh.
  const sessionsRef = React.useRef(new Map<string, BatchSession>());
  const sessionTabRef = React.useRef<string | null>(null);
  // The live input, for snapshotting the outgoing tab's session
  // without making the effect depend on every keystroke.
  const inputRef = React.useRef({ testType, name, paramValues, targets, collect });
  inputRef.current = { testType, name, paramValues, targets, collect };
  React.useEffect(() => {
    // Prune sessions whose tab closed the dialog (or closed): their
    // next open is a fresh one. The active tab's own session is
    // exempt while it is open here.
    for (const tabId of sessionsRef.current.keys()) {
      if (open && tabId === store.activeTabId) continue;
      const origin = getTabState(tabId);
      if (!origin || origin.selector?.kind !== "batch-analyze") sessionsRef.current.delete(tabId);
    }
    if (!open) {
      if (sessionTabRef.current && !sessionsRef.current.has(sessionTabRef.current)) sessionTabRef.current = null;
      return;
    }
    const tabId = store.activeTabId;
    if (sessionTabRef.current === tabId && sessionsRef.current.get(tabId)?.tableId === targetTableId) return;
    // Snapshot the outgoing tab's input before this tab's session
    // (restored or fresh) replaces it in state.
    const outgoing = sessionTabRef.current;
    if (outgoing && outgoing !== tabId && sessionsRef.current.has(outgoing)) {
      sessionsRef.current.set(outgoing, { tableId: sessionsRef.current.get(outgoing)!.tableId, ...inputRef.current });
    }
    sessionTabRef.current = tabId;
    const saved = sessionsRef.current.get(tabId);
    if (saved && saved.tableId === targetTableId) {
      setTestType(saved.testType);
      setName(saved.name);
      setParamValues(saved.paramValues);
      setTargets(saved.targets);
      setCollect(saved.collect);
      return;
    }
    const originType = nodesRef.current[targetTableId]?.tableType ?? "column";
    const first = TESTS.find((t) => analysisOffered(t.value, originType));
    const freshTestType = first ? first.value : testType;
    sessionsRef.current.set(tabId, {
      tableId: targetTableId,
      testType: freshTestType,
      name: "",
      paramValues: {},
      targets: new Set([targetTableId]),
      collect: true,
    });
    setName("");
    setParamValues({});
    setCollect(true);
    setTargets(new Set([targetTableId]));
    if (first) setTestType(first.value);
    // testType is read only for the fresh-session fallback above;
    // depending on it would re-run this on every test change (the
    // same-session guard would no-op, but the prune would churn).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, targetTableId, store.activeTabId, getTabState]);

  // Live offered/skipped preview: a dry run of the very planner Apply
  // dispatches through, so the preview cannot disagree with the run.
  // Invalid settings for the chosen test surface here, loudly, and
  // disable Apply. useMemo on [testType, targets, name, nodes]:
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
        paramValues as AnalysisParams,
        [...targets],
        name.trim() || undefined,
        () => "preview",
      );
      return { report: planned.report };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }, [open, testType, paramValues, targets, name, nodes, childOrder]);

  if (!open) return null;

  const canApply = targets.size > 0 && preview.error === undefined && preview.report !== undefined;

  const apply = () => {
    if (!canApply) return;
    // Capture the origin tab (sweep 131): the collector below is
    // async, and the user may activate another tab while it runs.
    // Everything it reads or writes is routed to this tab, never to
    // whichever tab happens to be active when it finishes.
    const originTabId = store.activeTabId;
    const submittedParams = { ...paramValues } as AnalysisParams;
    let report: BatchReport;
    try {
      report = batchRunAnalysis(testType, paramValues as AnalysisParams, [...targets], name.trim() || undefined);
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
            const originNodes = getTabState(originTabId)?.nodes;
            if (!originNodes) {
              return { error: "the tab this batch started in has closed" };
            }
            const table = originNodes[created.tableId];
            if (!table?.data) {
              return { error: `table “${created.tableName}” no longer exists` };
            }
            // The params the created node actually carries (stored by
            // the planner), falling back to the submitted settings if
            // the node vanished between creation and collection.
            const createdNode = originNodes[created.analysisId];
            return {
              data: table.data,
              analysisType: report.analysisType,
              params: createdNode?.analysisParams ?? submittedParams,
            };
          },
        });
        createTableWithDataInTab(originTabId, "column", batchResultsTableData(report, outcomes), "Batch results");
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
      description="Run one test on several tables at once, with the settings below."
      footer={
        <Button variant="accent" disabled={!canApply} onClick={apply}>
          Batch Analyze
        </Button>
      }
    >
      <Field label="Test">
        <Select
          value={testType}
          onChange={(value) => {
            setTestType(value as AnalysisType);
            // Settings belong to the test they were set for; carrying
            // them to another test would refuse (or worse, misapply).
            setParamValues({});
          }}
          options={TESTS}
          placeholder="Choose a test…"
        />
      </Field>
      {paramFields.map((field) => {
        if (field.kind === "choice") {
          const stored = paramValues[field.key];
          return (
            <Field key={field.key} label={field.label}>
              <Select
                value={typeof stored === "string" ? stored : ""}
                onChange={(value) => setParam(field.key, value === "" ? undefined : value)}
                options={(field.choices ?? []).map((choice) => ({ value: choice, label: choice }))}
                placeholder={
                  field.defaultValue !== undefined ? `Default (${String(field.defaultValue)})` : "Default"
                }
                ariaLabel={field.label}
              />
            </Field>
          );
        }
        if (field.kind === "yesno") {
          const stored = paramValues[field.key];
          const checked =
            typeof stored === "boolean"
              ? stored
              : typeof field.defaultValue === "boolean"
                ? field.defaultValue
                : false;
          return (
            <label key={field.key} className="flex items-center gap-2 text-regular">
              <Checkbox checked={checked} onChange={(next) => setParam(field.key, next)} aria-label={field.label} />
              {field.label}
            </label>
          );
        }
        const stored = paramValues[field.key];
        return (
          <Field key={field.key} label={field.label}>
            <NumberInput
              value={
                typeof stored === "number"
                  ? stored
                  : typeof field.defaultValue === "number"
                    ? field.defaultValue
                    : null
              }
              onChange={(value) => setParam(field.key, value ?? undefined)}
              min={field.min}
              max={field.max}
              aria-label={field.label}
            />
          </Field>
        );
      })}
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
        Settings left at their default use the test's own default. Which data sets each table
        analyzes stays per-table — edit a created analysis afterward to change those.
      </p>
    </Dialog>
  );
}
