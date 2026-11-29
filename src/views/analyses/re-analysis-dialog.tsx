// E7 — the re-analysis dialog: Prism asks before running a kind of analysis
// already performed on this table ("You have already performed this kind of
// analysis…", captured live from Prism 11 in deep-dive/b2-twoway-params-raw.txt).
// The two options are Prism's, verbatim: analyze again (a new results sheet),
// or change the parameters of the existing analysis (modifying the existing
// results). Cancel creates nothing. The default is "analyze again", as Prism
// leaves it selected.
import * as React from "react";
import { Button, RadioList } from "../../ui/controls";
import { Dialog } from "../../ui/dialog";
import { useProjectStore } from "../../store/use-project-store";
import { analysisLabel } from ".";
import { editableTarget, existingAnalysesFor, typesForPickerValue, uneditableReason } from "./change-params";
import { useStartAnalysis } from "./use-analysis-launcher";

type Choice = "again" | "change";

export function ReanalysisDialog() {
  const { nodes, childOrder, selector, closeSelector, openSelector } = useProjectStore();
  const startAnalysis = useStartAnalysis();
  const [choice, setChoice] = React.useState<Choice>("again");
  // Prism leaves "analyze again" selected each time the dialog opens.
  React.useEffect(() => setChoice("again"), [selector]);

  if (selector?.kind !== "re-analysis") return null;
  const table = nodes[selector.tableId];
  if (!table || table.type !== "table") return null;
  const types = typesForPickerValue(selector.testType);
  const candidates = existingAnalysesFor(nodes, childOrder, selector.tableId, types);
  if (candidates.length === 0) return null;
  const target = editableTarget(nodes, candidates);
  const reason = target ? undefined : uneditableReason(nodes, candidates);

  const options: { value: Choice; label: string }[] = [
    { value: "again", label: "Analyze this table again, creating a new results sheet." },
    ...(target
      ? [
          {
            value: "change" as Choice,
            // With several of the kind, name the one that would change (the
            // most recent editable one); with exactly one, Prism's wording.
            label:
              candidates.length > 1
                ? `Change the parameters of the existing analysis “${target.name}”, modifying the existing results.`
                : "Change the parameters of the existing analysis, modifying the existing results.",
          },
        ]
      : []),
  ];

  const run = () => {
    if (choice === "change" && target) {
      openSelector({ kind: "edit-analysis-params", nodeId: target.id });
      return;
    }
    // Analyze again: resume the launch the dialog interrupted, with the
    // guard skipped — the user just chose this. A wizard opening replaces
    // this selector; a direct run closes it.
    if (startAnalysis(selector.tableId, selector.testType, selector.forGraph, { skipReanalysisGuard: true })) return;
    closeSelector();
  };

  return (
    <Dialog
      open
      onClose={closeSelector}
      onReturn={run}
      title="Already performed this kind of analysis"
      description={`You have already performed this kind of analysis (${analysisLabel(selector.testType)} of “${table.name}”).`}
      footer={
        <Button variant="accent" onClick={run}>
          OK
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <RadioList value={choice} onChange={setChoice} options={options} />
        {reason && <p className="text-small text-secondary">{reason}</p>}
      </div>
    </Dialog>
  );
}
