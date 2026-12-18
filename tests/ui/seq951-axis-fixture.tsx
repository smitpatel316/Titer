// Seq 951 (#21) fixture: an XY scatter on 0..100000 with automatic axis
// formats, so the rendered tick labels can be checked separator-free
// ("100000", not "100,000") through the real GraphView/Plotly pipeline.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { version } from "../../package.json";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { newGraphOptions } from "../../src/views/graphs";
import "../../src/styles.css";

setTauriInvokeHandler((command: string) => {
  if (command === "plugin:app|version") return Promise.resolve(version);
  if (command === "plugin:dialog|message" || command === "dialog_message") return Promise.resolve("Ok");
  if (command.startsWith("dialog_gate_")) return Promise.resolve(undefined);
  return Promise.resolve(undefined);
});

function Harness() {
  const { loadProject, activeNode } = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Large",
          tableType: "xy",
          parentId: null,
          data: {
            columns: ["Title", "X", "Y"],
            rows: [
              ["", "0", "0"],
              ["", "50000", "50000"],
              ["", "100000", "100000"],
            ],
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Large values",
          graphType: "xy-scatter",
          parentId: "t1",
          graphOptions: { ...newGraphOptions("xy-scatter"), xMin: 0, xMax: 100000, yMin: 0, yMax: 100000 },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: false });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="min-h-0 flex-1">{activeNode?.type === "graph" && <GraphView node={activeNode} />}</div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <Harness />
    </LayoutProvider>
  </ProjectProvider>,
);
