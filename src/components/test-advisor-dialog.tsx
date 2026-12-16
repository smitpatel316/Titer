// Guided statistical test advisor ("Which test should I run?"):
// renders the branch-relevant questions from `src/lib/guidance.ts` and
// displays live plain-language recommendations with one-click launching onto
// the active table when compatible.
import * as React from "react";
import { SparkleIcon } from "@phosphor-icons/react";
import { Button, cn } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { useProjectStore } from "../store/use-project-store";
import {
  inferGuidanceFromTable,
  pruneGuidanceAnswers,
  recommendTests,
  visibleGuidanceQuestions,
  type GuidanceAnswers,
} from "../lib/guidance";
import type { AnalysisType } from "../stats/types";
import {
  analysisLabel,
  analysisTypesOfferedForTable,
  pickerValueForAnalysis,
  tableTypesSupportingAnalysis,
} from "../views/analyses";
import { useStartAnalysis } from "../views/analyses/use-analysis-launcher";
import { TABLES } from "../views/tables";

const DEFAULT_ANSWERS: GuidanceAnswers = { goal: "compare", outcome: "continuous" };

export function TestAdvisorDialog() {
  const { selector, nodes, activeNode, closeSelector } = useProjectStore();
  const startAnalysis = useStartAnalysis();
  const [answers, setAnswers] = React.useState<Partial<GuidanceAnswers>>(DEFAULT_ANSWERS);

  const open = selector?.kind === "test-advisor";
  const targetNode =
    (open && selector.tableId ? nodes[selector.tableId] : undefined) ??
    (activeNode?.type === "table" ? activeNode : activeNode?.parentId ? nodes[activeNode.parentId] : undefined);
  const targetTable = targetNode?.type === "table" ? targetNode : undefined;
  const targetTableId = targetTable?.id ?? null;
  const tableDefaults = React.useMemo(
    () =>
      targetTable?.data ? inferGuidanceFromTable(targetTable.tableType ?? "column", targetTable.data) : DEFAULT_ANSWERS,
    [targetTable],
  );
  const tableDefaultsRef = React.useRef(tableDefaults);
  tableDefaultsRef.current = tableDefaults;

  React.useEffect(() => {
    if (!open) return;
    setAnswers(tableDefaultsRef.current);
  }, [open, targetTableId]);

  if (!open) return null;
  const offeredOnTarget = targetTable
    ? new Set(analysisTypesOfferedForTable(targetTable.tableType ?? "column", targetTable.data))
    : null;

  const questions = visibleGuidanceQuestions(answers);
  const recommendations = answers.goal ? recommendTests(answers as GuidanceAnswers) : [];
  // An empty recommendation list can mean "not answered yet" rather than
  // "no such model": distribution without a groups answer, and predict +
  // categorical before the yes/no question is answered, both wait on the
  // user — claiming Titer has no model then would be wrong.
  const awaitingAnswer =
    (answers.goal === "distribution" && answers.groups === undefined) ||
    (answers.goal === "predict" && answers.outcome === "categorical" && answers.binaryOutcome === undefined);

  const choose = (questionId: string, value: string | number | boolean) => {
    setAnswers((prev) => pruneGuidanceAnswers({ ...prev, [questionId]: value }));
  };

  const launch = (analysis: AnalysisType) => {
    if (!targetTable) return;
    closeSelector();
    startAnalysis(targetTable.id, pickerValueForAnalysis(analysis));
  };

  return (
    <Dialog
      open
      onClose={closeSelector}
      size="wide"
      title="Which test should I run?"
      description={
        targetTable
          ? `Answer what you are measuring — we'll recommend tests you can run directly on “${targetTable.name}”.`
          : "Answer what you are measuring to see which statistical test fits your data best."
      }
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button onClick={() => setAnswers({})}>Start over</Button>
            {targetTable && (
              <Button onClick={() => setAnswers(tableDefaults)}>Match table</Button>
            )}
          </div>
          <Button variant="accent" onClick={closeSelector}>
            Done
          </Button>
        </div>
      }
    >
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="flex flex-col gap-3">
          {questions.map((question, stepIndex) => {
            const current = (answers as Record<string, unknown>)[question.id];
            return (
              <fieldset
                key={question.id}
                className="flex flex-col gap-1.5 rounded-lg border border-separator bg-surface px-3 py-2.5"
              >
                <legend className="px-1 text-small-strong text-primary">
                  {stepIndex + 1}. {question.prompt}
                </legend>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {question.options.map((opt) => {
                    const selected = current === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        aria-pressed={selected}
                        title={opt.hint}
                        onClick={() => choose(question.id, opt.value)}
                        className={cn(
                          "rounded-md border px-2.5 py-1.5 text-left text-small transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent",
                          selected
                            ? "border-accent bg-accent text-on-accent"
                            : "border-separator bg-background text-primary hover:bg-selected",
                        )}
                      >
                        <div className="font-medium">{opt.label}</div>
                        {opt.hint && (
                          <div className={cn("text-caption", selected ? "text-on-accent" : "text-secondary")}>
                            {opt.hint}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>

        <section aria-label="Recommended tests" className="flex flex-col gap-3">
          <div className="flex items-center gap-1.5 text-small-strong text-primary">
            <SparkleIcon className="size-4 text-accent-text" aria-hidden="true" />
            <span>Recommended tests</span>
          </div>
          {!answers.goal ? (
            <p className="rounded-lg border border-separator bg-surface px-3 py-4 text-small text-secondary">
              Choose a goal on the left to see matching tests.
            </p>
          ) : recommendations.length === 0 ? (
            <p className="rounded-lg border border-separator bg-surface px-3 py-4 text-small text-secondary">
              {awaitingAnswer
                ? "Answer the remaining question on the left to see matching tests."
                : "Titer does not currently include a model for that combination (for example, multinomial regression with more than two outcome categories)."}
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {recommendations.map((rec, index) => {
                const label = analysisLabel(rec.analysis);
                const compatible = offeredOnTarget ? offeredOnTarget.has(rec.analysis) : false;
                const supportedTables = tableTypesSupportingAnalysis(rec.analysis)
                  .map((t) => TABLES[t].label)
                  .join(", ");
                const canCheckFirst = rec.checkFirst && offeredOnTarget?.has(rec.checkFirst);
                return (
                  <div
                    key={rec.analysis}
                    className="flex flex-col gap-2 rounded-lg border border-separator bg-surface p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-regular font-semibold text-primary">{label}</span>
                          {index === 0 && (
                            <span className="rounded bg-accent/15 px-1.5 py-0.5 text-caption font-medium text-accent-text">
                              Best match
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-small text-primary">{rec.why}</p>
                      </div>
                    </div>
                    {rec.checkFirst && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-separator bg-background px-2.5 py-1.5 text-small">
                        <span className="text-secondary">
                          Recommended first step: <strong className="text-primary">{analysisLabel(rec.checkFirst)}</strong>
                        </span>
                        {canCheckFirst && targetTable && (
                          <Button size="small" onClick={() => launch(rec.checkFirst!)}>
                            Run {analysisLabel(rec.checkFirst)}
                          </Button>
                        )}
                      </div>
                    )}
                    {rec.caveats.length > 0 && (
                      <ul className="list-disc space-y-0.5 pl-4 text-small text-secondary">
                        {rec.caveats.map((caveat, ci) => (
                          <li key={ci}>{caveat}</li>
                        ))}
                      </ul>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {targetTable ? (
                        compatible ? (
                          <Button
                            size="small"
                            variant={index === 0 ? "accent" : "default"}
                            onClick={() => launch(rec.analysis)}
                          >
                            Run on “{targetTable.name}”
                          </Button>
                        ) : (
                          <span className="text-caption text-secondary">
                            “{targetTable.name}” ({TABLES[targetTable.tableType ?? "column"].label}) cannot run this —
                            needs: {supportedTables}.
                          </span>
                        )
                      ) : (
                        <span className="text-caption text-secondary">Works on: {supportedTables} tables.</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Dialog>
  );
}
