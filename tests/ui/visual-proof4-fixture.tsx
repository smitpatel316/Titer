// Visual-proof fixture (plane4 lane D): one graph per surface the
// Round 2-3 lanes shipped without a rendered look — density / ridgeline /
// waterfall curves, log axes with minor ticks, an axis break, and a
// transparent-background graph. `?view=<graphId>` picks the first graph;
// the buttons switch live so a spec can also check the inspector panel.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";
import "../../src/styles.css";

const CTRL = ["8.9", "9.4", "9.8", "10.1", "10.3", "10.0", "9.6", "10.6", "9.2", "10.9", "10.4", "9.9"];
const TREATED = ["18", "19", "21", "22", "20", "23", "19.5", "21.5", "20.5", "22.5", "18.5", "20"];
const WIDE = ["2", "3", "2.5", "12", "13", "12.5", "3.2", "11.8", "2.8", "12.8", "3.4", "11.4"];

function Harness() {
  const { loadProject, nodes, activeNode, setActiveNode } = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const view = new URLSearchParams(window.location.search).get("view") ?? "g-density";
    const colRows = CTRL.map((_, i) => [`R${i + 1}`, CTRL[i], TREATED[i], WIDE[i]]);
    loadProject({
      nodes: {
        tcol: {
          id: "tcol",
          type: "table",
          name: "Groups",
          tableType: "column",
          parentId: null,
          data: { columns: ["Title", "Ctrl", "Treated", "Wide"], rows: colRows },
        },
        tstep: {
          id: "tstep",
          type: "table",
          name: "Steps",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Change"],
            rows: [
              ["A", "10"],
              ["B", "-3"],
              ["C", "5"],
              ["D", "-2"],
              ["E", "4"],
            ],
          },
        },
        txy: {
          id: "txy",
          type: "table",
          name: "Log XY",
          tableType: "xy",
          parentId: null,
          data: {
            columns: ["Title", "X", "Y"],
            rows: [
              ["p1", "1", "3"],
              ["p2", "10", "30"],
              ["p3", "100", "300"],
              ["p4", "1000", "3000"],
              ["p5", "5", "50"],
            ],
          },
        },
        txy2: {
          id: "txy2",
          type: "table",
          name: "Break XY",
          tableType: "xy",
          parentId: null,
          data: {
            columns: ["Title", "X", "Y"],
            rows: [
              ["q1", "10", "20"],
              ["q2", "30", "60"],
              ["q3", "50", "100"],
              ["q4", "850", "1700"],
              ["q5", "950", "1900"],
            ],
          },
        },
        "g-density": {
          id: "g-density",
          type: "graph",
          name: "Density",
          graphType: "density-plot",
          parentId: "tcol",
          graphOptions: { ...DEFAULT_GRAPH_OPTIONS, showLegend: true },
        },
        "g-ridge-max": {
          id: "g-ridge-max",
          type: "graph",
          name: "Ridgeline Max Overlap",
          graphType: "ridgeline-plot",
          parentId: "tcol",
          graphOptions: { ...DEFAULT_GRAPH_OPTIONS, showLegend: true, ridgelineOverlap: 3 },
        },
        "g-ridge-min": {
          id: "g-ridge-min",
          type: "graph",
          name: "Ridgeline Min Overlap",
          graphType: "ridgeline-plot",
          parentId: "tcol",
          graphOptions: { ...DEFAULT_GRAPH_OPTIONS, showLegend: true, ridgelineOverlap: 0.1 },
        },
        "g-waterfall": {
          id: "g-waterfall",
          type: "graph",
          name: "Waterfall",
          graphType: "waterfall",
          parentId: "tstep",
        },
        "g-logxy": {
          id: "g-logxy",
          type: "graph",
          name: "Log XY",
          graphType: "xy-scatter",
          parentId: "txy",
          graphOptions: {
            ...DEFAULT_GRAPH_OPTIONS,
            xScale: "log10",
            yScale: "log10",
            yMinorTicks: [3, 30, 300],
            xMinorTicks: [3, 30, 300],
          },
        },
        "g-breakxy": {
          id: "g-breakxy",
          type: "graph",
          name: "Break XY",
          graphType: "xy-scatter",
          parentId: "txy2",
          graphOptions: {
            ...DEFAULT_GRAPH_OPTIONS,
            xBreak: { segments: 2, style: "/", gapPercent: 8, ranges: [{ min: 0, max: 60 }, { min: 800, max: 1000 }] },
          },
        },
        "g-transparent": {
          id: "g-transparent",
          type: "graph",
          name: "Transparent Bg",
          graphType: "individual",
          parentId: "tcol",
          graphOptions: { ...DEFAULT_GRAPH_OPTIONS, background: "transparent" },
        },
      },
      rootOrder: ["tcol", "tstep", "txy", "txy2"],
      childOrder: {
        tcol: ["g-density", "g-ridge-max", "g-ridge-min", "g-transparent"],
        tstep: ["g-waterfall"],
        txy: ["g-logxy"],
        txy2: ["g-breakxy"],
        "g-density": [],
        "g-ridge-max": [],
        "g-ridge-min": [],
        "g-waterfall": [],
        "g-logxy": [],
        "g-breakxy": [],
        "g-transparent": [],
      },
      activeNodeId: view,
      filePath: null,
    });
    setLayout({ inspector: true });
  }, [loadProject, setLayout]);

  const buttons: Array<[string, string]> = [
    ["g-density", "Density"],
    ["g-ridge-max", "Ridge Max"],
    ["g-ridge-min", "Ridge Min"],
    ["g-waterfall", "Waterfall"],
    ["g-logxy", "Log XY"],
    ["g-breakxy", "Break XY"],
    ["g-transparent", "Transparent"],
  ];

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        {buttons.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setActiveNode(id)}>
            {label}
          </button>
        ))}
      </div>
      {/* Magenta backing reveals whether a transparent-background graph
          really lets the sheet behind it through. */}
      <div className="min-h-0 flex-1" style={{ background: "#c026d3" }}>
        {activeNode?.type === "graph" && nodes[activeNode.id] && <GraphView node={activeNode} />}
      </div>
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
