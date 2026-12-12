import * as React from "react";
import { createRoot } from "react-dom/client";
import { SimulateDataDialog } from "../../src/components/simulate-data-dialog";
import { WandDialog } from "../../src/components/wand-dialog";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function Harness() {
  const { loadProject, openSelector, selector, nodes, childOrder } = useProjectStore();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        t_example: {
          id: "t_example",
          type: "table",
          name: "Reference Plate",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl", "Drug"],
            rows: [
              ["R1", "10", "18"],
              ["R2", "11", "20"],
              ["R3", "12", "22"],
            ],
          },
        },
        a1: {
          id: "a1",
          type: "analysis",
          name: "Compare Ctrl vs Drug",
          analysisType: "compare-two-groups",
          parentId: "t_example",
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Reference Graph",
          graphType: "mean-error",
          parentId: "t_example",
        },
        t_target: {
          id: "t_target",
          type: "table",
          name: "New Plate",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Vehicle", "Compound"],
            rows: [
              ["R1", "9", "16"],
              ["R2", "10", "19"],
              ["R3", "11", "21"],
            ],
          },
        },
      },
      rootOrder: ["t_example", "t_target"],
      childOrder: { t_example: ["a1", "g1"], t_target: [], a1: [], g1: [] },
      activeNodeId: "t_target",
      filePath: null,
    });
  }, [loadProject]);

  const targetChildren = (childOrder.t_target ?? [])
    .map((id) => nodes[id])
    .filter((n): n is NonNullable<typeof n> => n !== undefined)
    .map((n) => ({ id: n.id, type: n.type, name: n.name }));

  return (
    <div style={{ padding: 24 }}>
      <div className="flex gap-2">
        <button type="button" onClick={() => openSelector({ kind: "simulate-data", tableId: "t_target" })}>
          Open Simulate
        </button>
        <button type="button" onClick={() => openSelector({ kind: "wand", tableId: "t_target" })}>
          Open Wand
        </button>
      </div>
      <div data-testid="active-selector">{selector?.kind ?? "none"}</div>
      <pre data-testid="target-children">{JSON.stringify(targetChildren)}</pre>
      <SimulateDataDialog />
      <WandDialog />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <Harness />
  </ProjectProvider>,
);
