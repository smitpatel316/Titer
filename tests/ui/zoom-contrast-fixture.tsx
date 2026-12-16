import * as React from "react";
import { createRoot } from "react-dom/client";
import { ConvertToNestedDialog } from "../../src/components/convert-to-nested-dialog";
import { Button, Checkbox, Input, RadioList, Segmented } from "../../src/ui/controls";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

// L8 zoom/contrast/focus pin fixture: the shared controls (ui/controls) and
// representative token text styles on the real stylesheet, plus the real
// ConvertToNestedDialog (a fixed-width dialog) for the 200%-zoom layout check.
function Fixture() {
  const { loadProject, openSelector } = useProjectStore();
  const [checked, setChecked] = React.useState(false);
  const [choice, setChoice] = React.useState("a");
  const [segment, setSegment] = React.useState("one");

  React.useEffect(() => {
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Groups",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl", "Treated"],
            rows: [
              ["R1", "10", "14"],
              ["R2", "11", "15"],
              ["R3", "12", "16"],
              ["R4", "13", "17"],
            ],
          },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
      filePath: null,
    });
  }, [loadProject]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <Button variant="accent" data-testid="accent-btn">
        Accent action
      </Button>
      <Button data-testid="default-btn">Default action</Button>
      <label className="flex items-center gap-2 text-regular">
        <Checkbox checked={checked} onChange={setChecked} />
        <span data-testid="checkbox-label">Include excluded values</span>
      </label>
      <Input data-testid="field-input" aria-label="Field" defaultValue="value" />
      <RadioList
        value={choice}
        onChange={setChoice}
        options={[
          { value: "a", label: "Choice A" },
          { value: "b", label: "Choice B" },
        ]}
      />
      <Segmented
        value={segment}
        onChange={setSegment}
        options={[
          { value: "one", label: "One" },
          { value: "two", label: "Two" },
        ]}
      />
      <p data-testid="secondary-text" className="bg-surface p-1 text-regular text-secondary">
        Secondary helper text that must stay readable.
      </p>
      <p data-testid="green-text" className="bg-surface p-1 text-regular text-support-green">
        Significant result
      </p>
      <p data-testid="red-text" className="bg-surface p-1 text-regular text-support-red">
        Not graphable
      </p>
      <a href="#top" data-testid="accent-link" className="bg-surface p-1 text-accent-text underline">
        Accent link
      </a>
      <Button onClick={() => openSelector({ kind: "convert-to-nested", tableId: "t1" })}>Open Convert To Nested</Button>
      <ConvertToNestedDialog />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <Fixture />
  </ProjectProvider>,
);
